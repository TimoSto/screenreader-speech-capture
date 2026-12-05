<#
.SYNOPSIS
  Sets up a Windows VM for screenreader-speech-capture: the socket voice, the bridge, a firewall
  rule and a desktop shortcut that starts the bridge.

.DESCRIPTION
  Run it as the normal user. Registering the voice and adding the firewall rule need administrator
  rights: the script asks for them once (UAC), and only if one of the two is missing. Running it
  again with the same answers changes nothing. Every value not given as a parameter is asked for.
  https://github.com/TimoSto/screenreader-speech-capture/blob/main/docs/usage/vm-setup.md#setup-script

.PARAMETER BridgeVersion
  Version of the bridge to install. Empty: the newest one.

.PARAMETER VoicePort
  Port the socket voice sends to and the bridge listens on (default 4449).

.PARAMETER VoiceName
  Name the screen reader lists the voice as (default "Text To Socket 127.0.0.1:<port>").

.PARAMETER RemoteAddress
  IP address or subnet of the test machine, the only one the firewall rule lets in. Empty: no rule.
#>
[CmdletBinding()]
param(
  [string]$BridgeVersion,
  [string]$VoicePort,
  [string]$VoiceName,
  [string]$RemoteAddress,
  # Internal: the elevated second run.
  [switch]$AdminStep,
  [string]$LogFile
)

$ErrorActionPreference = 'Stop'

# Keep this file ASCII: Windows PowerShell 5.1 reads a file without a BOM in the ANSI code page.
$BridgePackage = '@screenreader-speech-capture/bridge'
$BridgeCommand = 'screenreader-speech-capture-bridge'
$VoicePackage = 'text-to-socket-engine'
$MinimumNode = [version]'22.12.0'
$DefaultTcpPort = 4449
$HttpPort = 5151
$PlaywrightPort = 3000
$McpPort = 8931
$VoiceHost = '127.0.0.1'
$DefaultVoiceId = 'textToSocketVoice'
$FirewallRuleName = 'screenreader-speech-capture'
$ShortcutName = 'Screen reader speech capture.lnk'
$TokenRoots = @(
  'HKLM:\SOFTWARE\Microsoft\Speech\Voices\Tokens',
  'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Speech\Voices\Tokens'
)

function Add-Report([string]$Kind, [string]$Message) {
  $line = "${Kind}: $Message"
  if ($LogFile) { Add-Content -LiteralPath $LogFile -Value $line -Encoding UTF8 }
  if ($Kind -eq 'warning') { Write-Warning $Message } else { Write-Host $line }
  if (-not $AdminStep) { $script:Report += $line }
}

function Test-Elevated {
  $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
  $principal = New-Object Security.Principal.WindowsPrincipal($identity)
  $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

function Get-Npm {
  # npm.cmd, not npm: the execution policy may block npm.ps1.
  $npm = Get-Command npm.cmd -ErrorAction SilentlyContinue
  if (-not $npm) { throw 'npm was not found. Reinstall Node.js, then open a new PowerShell.' }
  $npm.Source
}

function Invoke-Npm([string[]]$Arguments) {
  & (Get-Npm) @Arguments
  if ($LASTEXITCODE -ne 0) { throw "npm $($Arguments -join ' ') failed (exit code $LASTEXITCODE)." }
}

function Get-NpmPrefix {
  (Invoke-Npm @('prefix', '-g') | Out-String).Trim()
}

function Assert-Node {
  $help = "Install Node.js $MinimumNode or newer (the LTS installer from nodejs.org), open a new PowerShell and run this script again."
  $node = Get-Command node.exe -ErrorAction SilentlyContinue
  if (-not $node) { throw "Node.js is not installed. $help" }
  $text = (& $node.Source --version | Out-String).Trim()
  if ($text -notmatch '^v(\d+\.\d+\.\d+)') { throw "Cannot read the Node.js version '$text'. $help" }
  if ([version]$Matches[1] -lt $MinimumNode) { throw "Node.js $text is too old. $help" }
}

# --- Answers ---------------------------------------------------------------------------------------

# The parameter if it was given (an invalid one fails), else asks until the answer is valid.
# $Check returns the value to use, or throws.
function Read-Setting([bool]$Given, [string]$Value, [string]$Prompt, [scriptblock]$Check) {
  if ($Given) { return & $Check $Value }
  while ($true) {
    $answer = (Read-Host $Prompt).Trim()
    try { return & $Check $answer } catch { Write-Warning $_.Exception.Message }
  }
}

function ConvertTo-Port([string]$Text) {
  if ($Text -eq '') { return $DefaultTcpPort }
  $port = 0
  if (-not [int]::TryParse($Text, [ref]$port) -or $port -lt 1 -or $port -gt 65535) {
    throw "'$Text' is not a port (1 to 65535)."
  }
  if (@($HttpPort, $PlaywrightPort, $McpPort) -contains $port) {
    throw "The bridge already uses port $port for something else."
  }
  $port
}

function ConvertTo-VoiceName([string]$Text, [int]$Port) {
  if ($Text -eq '') { return "Text To Socket ${VoiceHost}:$Port" }
  # The name passes through a .cmd file and rundll32.
  if ($Text -match '["%&|<>^!\\\x00-\x1f]') { throw 'The name must not contain " % & | < > ^ ! or \.' }
  $Text
}

function ConvertTo-Version([string]$Text) {
  if ($Text -eq '') {
    $Text = (Invoke-Npm @('view', $BridgePackage, 'version') | Out-String).Trim()
    Write-Host "Newest bridge version: $Text"
  }
  if ($Text -notmatch '^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$') {
    throw "'$Text' is not an exact version such as 1.2.3."
  }
  $Text
}

# An address or subnet in one form: "10.0.0.5" or "10.0.0.0/24". Windows shows a rule's IPv4 subnet
# with a netmask, so that is read too.
function ConvertTo-Address([string]$Text) {
  if ($Text -eq '') { return '' }
  $invalid = "'$Text' is not an IP address or a subnet such as 192.168.122.0/24."
  $parts = $Text.Split('/')
  $ip = $null
  if ($parts.Count -gt 2 -or -not [Net.IPAddress]::TryParse($parts[0], [ref]$ip)) { throw $invalid }
  $v4 = $ip.AddressFamily -eq [Net.Sockets.AddressFamily]::InterNetwork
  # TryParse also takes short forms such as "5".
  if ($v4 -and $parts[0] -notmatch '^\d{1,3}(\.\d{1,3}){3}$') { throw $invalid }
  $bytes = $ip.GetAddressBytes()
  $bits = $bytes.Count * 8
  $length = $bits
  if ($parts.Count -eq 2) {
    $mask = $null
    if ($parts[1] -match '^\d{1,3}$') {
      $length = [int]$parts[1]
    } elseif ($v4 -and [Net.IPAddress]::TryParse($parts[1], [ref]$mask)) {
      $binary = -join ($mask.GetAddressBytes() | ForEach-Object { [Convert]::ToString($_, 2).PadLeft(8, '0') })
      if ($binary -notmatch '^1*0*$') { throw $invalid }
      $length = $binary.TrimEnd('0').Length
    } else {
      throw $invalid
    }
  }
  if ($length -gt $bits) { throw $invalid }
  if ($length -eq 0 -or @('0.0.0.0', '::') -contains $ip.ToString()) {
    throw 'The port has no authentication: name the test machine or its subnet, not every address.'
  }
  # The network address of the subnet.
  for ($i = 0; $i -lt $bytes.Count; $i++) {
    $keep = [Math]::Max(0, [Math]::Min(8, $length - 8 * $i))
    $bytes[$i] = [byte]($bytes[$i] -band ((0xFF -shl (8 - $keep)) -band 0xFF))
  }
  $network = (New-Object Net.IPAddress(, $bytes)).ToString()
  if ($length -eq $bits) { $network } else { "$network/$length" }
}

# --- Socket voice ----------------------------------------------------------------------------------

function Test-Voice([string]$Id, [string]$Name, [string]$Port) {
  foreach ($root in $TokenRoots) {
    $key = Join-Path $root $Id
    if (-not (Test-Path -LiteralPath $key)) { return $false }
    if ($Name) {
      $token = Get-ItemProperty -LiteralPath $key
      if ($token.'(default)' -cne $Name -or $token.Host -ne $VoiceHost -or $token.Port -ne $Port) {
        return $false
      }
    }
  }
  $true
}

function Test-CustomVoiceNeeded([string]$Name, [int]$Port) {
  $Port -ne $DefaultTcpPort -or $Name -cne "Text To Socket ${VoiceHost}:$DefaultTcpPort"
}

# Runs one of the engine's .cmd files. It reports errors in a message box and returns no usable exit
# code, so the caller checks the registry afterwards.
function Invoke-VoiceCommand([string]$Name, [string]$Arguments) {
  $path = Join-Path (Get-NpmPrefix) "$Name.cmd"
  $start = New-Object Diagnostics.ProcessStartInfo
  $start.FileName = $env:ComSpec
  $start.Arguments = "/d /s /c `"`"$path`" $Arguments`""
  $start.UseShellExecute = $false
  $process = [Diagnostics.Process]::Start($start)
  if (-not $process.WaitForExit(120000)) {
    & taskkill.exe /T /F /PID $process.Id | Out-Null
    throw "$Name did not finish within two minutes (is an error message box open?)."
  }
}

function Install-Voice([string]$Name, [int]$Port) {
  $custom = Test-CustomVoiceNeeded $Name $Port
  $id = "ssc$Port"
  $needRegister = -not (Test-Voice $DefaultVoiceId)
  $needVoice = $custom -and -not (Test-Voice $id $Name $Port)
  if (-not ($needRegister -or $needVoice)) { return }

  if (-not (Test-Path -LiteralPath (Join-Path (Get-NpmPrefix) "$VoicePackage-register.cmd"))) {
    Invoke-Npm @('install', '-g', $VoicePackage) | Out-Host
  }
  if ($needRegister) {
    # Only when missing: registering again would undo a language added to the default voice.
    Invoke-VoiceCommand "$VoicePackage-register" ''
    if (-not (Test-Voice $DefaultVoiceId)) { throw 'The socket voice is not registered.' }
    Add-Report 'done' 'installed and registered the socket voice'
  }
  if ($needVoice) {
    Invoke-VoiceCommand "$VoicePackage-add-voice" "$id `"$Name`" $VoiceHost $Port voice=$id"
    if (-not (Test-Voice $id $Name $Port)) {
      throw "The voice '$Name' ($id) is not registered in both the 64-bit and the 32-bit view."
    }
    Add-Report 'done' "added the voice '$Name' ($id), which sends to ${VoiceHost}:$Port"
  }
}

# --- Firewall --------------------------------------------------------------------------------------

# Whether a rule of this script already lets $Address reach the HTTP port. Only reads. "No" if the
# rules can't be read, so the elevated run looks again.
function Test-FirewallRule([string]$Address) {
  try {
    $rules = @(Get-NetFirewallRule -DisplayName $FirewallRuleName -ErrorAction Stop)
    foreach ($rule in $rules) {
      if ("$($rule.Enabled)" -ne 'True' -or "$($rule.Direction)" -ne 'Inbound' -or
        "$($rule.Action)" -ne 'Allow' -or "$($rule.Profile)" -ne 'Any') { continue }
      $port = $rule | Get-NetFirewallPortFilter -ErrorAction Stop
      if ($port.Protocol -ne 'TCP' -or @($port.LocalPort) -notcontains "$HttpPort") { continue }
      $filter = $rule | Get-NetFirewallAddressFilter -ErrorAction Stop
      foreach ($remote in @($filter.RemoteAddress)) {
        try { if ((ConvertTo-Address $remote) -eq $Address) { return $true } } catch { continue }
      }
    }
  } catch {
    return $false
  }
  $false
}

# Only ever adds a rule: existing rules, also ones of an earlier run, stay as they are.
function Add-FirewallRule([string]$Address) {
  if (Test-FirewallRule $Address) { return }
  New-NetFirewallRule -DisplayName $FirewallRuleName `
    -Direction Inbound -Protocol TCP -LocalPort $HttpPort -Action Allow -Profile Any `
    -RemoteAddress $Address | Out-Null
  Add-Report 'done' "added a firewall rule: TCP $HttpPort from $Address"
}

function Show-BlockRules {
  try {
    $blocking = @(Get-NetFirewallRule -Direction Inbound -Action Block -Enabled True -ErrorAction Stop |
        Where-Object DisplayName -like '*node*')
  } catch {
    return
  }
  if ($blocking.Count -gt 0) {
    Add-Report 'warning' "$($blocking.Count) firewall rule(s) block node. Block wins over Allow; this script does not remove them (see vm-setup.md#firewall)."
  }
}

# --- Bridge ----------------------------------------------------------------------------------------

function Get-InstalledBridgeVersion {
  # `npm ls` exits with 1 for problems elsewhere in the global folder, and still prints the list.
  $list = & (Get-Npm) ls -g --depth=0 --json | Out-String | ConvertFrom-Json
  if ($list.dependencies) { $list.dependencies.$BridgePackage.version }
}

function Install-Bridge([string]$Version) {
  if ((Get-InstalledBridgeVersion) -eq $Version) {
    Add-Report 'unchanged' "bridge $Version is already installed"
    return
  }
  if (Get-NetTCPConnection -State Listen -LocalPort $HttpPort -ErrorAction SilentlyContinue) {
    throw "Something listens on port $HttpPort. Stop the running bridge, then run this script again."
  }
  Invoke-Npm @('install', '-g', "$BridgePackage@$Version") | Out-Host
  Add-Report 'done' "installed bridge $Version"
}

function Save-TcpPort([string]$Bridge, [int]$Port) {
  & $Bridge --tcp-port $Port --save-config | Out-Host
  if ($LASTEXITCODE -ne 0) { throw "Saving the TCP port failed (exit code $LASTEXITCODE)." }
  Add-Report 'done' "the bridge listens for the voice on port $Port (config file)"
}

function Set-Shortcut([string]$Bridge) {
  $path = Join-Path ([Environment]::GetFolderPath('Desktop')) $ShortcutName
  $target = Join-Path $env:SystemRoot 'System32\cmd.exe'
  # /k keeps the window open, so an error stays readable.
  $arguments = "/s /k `"`"$Bridge`"`""
  $shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut($path)
  if ((Test-Path -LiteralPath $path) -and $shortcut.TargetPath -eq $target -and $shortcut.Arguments -eq $arguments) {
    Add-Report 'unchanged' "the desktop shortcut exists"
    return
  }
  $shortcut.TargetPath = $target
  $shortcut.Arguments = $arguments
  $shortcut.WorkingDirectory = $env:USERPROFILE
  $shortcut.Description = 'Starts the screen reader speech capture bridge'
  $shortcut.Save()
  Add-Report 'done' "created the desktop shortcut '$ShortcutName'"
}

# --- Elevated run ----------------------------------------------------------------------------------

function Invoke-AdminWork([string]$Name, [int]$Port, [string]$Address) {
  Install-Voice $Name $Port
  if ($Address) { Add-FirewallRule $Address }
}

function Start-AdminStep([string]$Name, [int]$Port, [string]$Address) {
  if (-not $PSCommandPath) { throw 'Save this script to a file and run the file.' }
  $log = [IO.Path]::GetTempFileName()
  $arguments = "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`" -AdminStep " +
    "-VoicePort $Port -VoiceName `"$Name`" -LogFile `"$log`""
  if ($Address) { $arguments += " -RemoteAddress $Address" }
  Write-Host 'Asking for administrator rights (socket voice, firewall)...'
  try {
    try {
      $process = Start-Process powershell.exe -Verb RunAs -ArgumentList $arguments -Wait -PassThru
    } catch {
      throw "Could not start the administrator step: $($_.Exception.Message)"
    }
    foreach ($line in @(Get-Content -LiteralPath $log -Encoding UTF8)) {
      Write-Host $line
      $script:Report += $line
    }
    if ($process.ExitCode -ne 0) { throw 'The administrator step failed (see above).' }
  } finally {
    Remove-Item -LiteralPath $log -ErrorAction SilentlyContinue
  }
}

if ($AdminStep) {
  try {
    Invoke-AdminWork $VoiceName ([int]$VoicePort) $RemoteAddress
    exit 0
  } catch {
    Add-Report 'error' $_.Exception.Message
    Read-Host 'Press Enter to close this window'
    exit 1
  }
}

# --- Main ------------------------------------------------------------------------------------------

$script:Report = @()
try {
  if ([Environment]::Is64BitOperatingSystem -and -not [Environment]::Is64BitProcess) {
    throw 'Run this script in the 64-bit PowerShell.'
  }
  Assert-Node
  $elevated = Test-Elevated
  if ($elevated) {
    Write-Warning 'This PowerShell runs as administrator. The bridge and its shortcut belong to the user who runs the screen reader, and the bridge must not run elevated.'
    if ((Read-Host 'Continue anyway? (y/N)') -ne 'y') { exit 1 }
  }

  $port = Read-Setting $PSBoundParameters.ContainsKey('VoicePort') $VoicePort `
    "Socket voice port [$DefaultTcpPort]" { param($t) ConvertTo-Port $t }
  $name = Read-Setting $PSBoundParameters.ContainsKey('VoiceName') $VoiceName `
    "Socket voice name [Text To Socket ${VoiceHost}:$port]" { param($t) ConvertTo-VoiceName $t $port }
  $version = Read-Setting $PSBoundParameters.ContainsKey('BridgeVersion') $BridgeVersion `
    'Bridge version [newest]' { param($t) ConvertTo-Version $t }
  $address = Read-Setting $PSBoundParameters.ContainsKey('RemoteAddress') $RemoteAddress `
    'IP address or subnet of the test machine, for the firewall [empty: no rule]' { param($t) ConvertTo-Address $t }

  Install-Bridge $version
  $bridge = Join-Path (Get-NpmPrefix) "$BridgeCommand.cmd"
  $canSave = (& $bridge --help | Out-String).Contains('--save-config')
  if (-not $canSave -and $port -ne $DefaultTcpPort) {
    throw "Bridge $version can't store the TCP port (--save-config). Choose a newer version, or port $DefaultTcpPort."
  }

  $needVoice = -not (Test-Voice $DefaultVoiceId) -or
    ((Test-CustomVoiceNeeded $name $port) -and -not (Test-Voice "ssc$port" $name $port))
  $needRule = $address -and -not (Test-FirewallRule $address)
  if (-not $needVoice) { Add-Report 'unchanged' 'the socket voice is registered' }
  if ($address -and -not $needRule) { Add-Report 'unchanged' "the firewall lets $address reach port $HttpPort" }
  if ($needVoice -or $needRule) {
    if ($elevated) { Invoke-AdminWork $name $port $address } else { Start-AdminStep $name $port $address }
  }
  Show-BlockRules

  if ($canSave) {
    Save-TcpPort $bridge $port
  } else {
    Add-Report 'warning' "Bridge $version can't store the TCP port: if its config file sets another one than $port, change it there."
  }
  Set-Shortcut $bridge
} catch {
  Write-Host ''
  Write-Host "Setup failed: $($_.Exception.Message)" -ForegroundColor Red
  exit 1
}

Write-Host ''
Write-Host 'Summary' -ForegroundColor Green
$script:Report | ForEach-Object { Write-Host "  $_" }
Write-Host ''
Write-Host 'Left to do by hand:'
Write-Host "  - Start the bridge with the shortcut '$ShortcutName'. The first start downloads Playwright and Chromium."
if (-not $address) {
  Write-Host "  - Open the firewall for port ${HttpPort}: run this script again with the test machine's address."
}
Write-Host "  - Install NVDA or JAWS and select the voice '$name'."
Write-Host "  - Check from the test machine: curl http://<vm-ip>:$HttpPort/api/v1/status"
Write-Host '  - Prepare the VM: auto-logon, no lock screen, 100 % scaling, no notifications, and start'
Write-Host '    the bridge and the screen reader at sign-in.'
Write-Host 'https://github.com/TimoSto/screenreader-speech-capture/blob/main/docs/usage/vm-setup.md'
