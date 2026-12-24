<#
.SYNOPSIS
  Sets up a Windows VM for screenreader-speech-capture: the socket voice, the bridge, a firewall
  rule and a desktop shortcut that starts the bridge.

.DESCRIPTION
  Run it as the normal user. Registering the voice, adding the firewall rule and turning off Chrome's
  offer to translate need administrator rights: the script asks for them once (UAC), and only if one
  of them is missing. Running it
  again with the same answers changes nothing. Every value not given as a parameter is asked for.
  https://github.com/TimoSto/screenreader-speech-capture/blob/main/docs/usage/vm-setup.md#setup-script

.PARAMETER BridgeVersion
  Version of the bridge to install. Empty: the installed one, or the newest if there is none. The
  word "newest" updates an installed bridge.

.PARAMETER VoicePort
  Port the socket voice sends to and the bridge listens on. Empty: the one saved in the bridge's
  config file, else 4449.

.PARAMETER VoiceName
  Name the voices share. Each voice shows its language after it, for example "Text To Socket
  127.0.0.1:4449 (German)". Empty: the name of the voices already registered, else "Text To Socket
  127.0.0.1:<port>".

.PARAMETER VoiceLanguages
  Languages to make a voice for, as hex SAPI language ids separated by commas, for example "40c"
  (French). A screen reader only lists a voice that carries its own language, and JAWS reads only the
  first language of a voice, so there is one voice per language.
  Empty: German (407) and English (409), plus the Windows display language when it is neither. Given
  explicitly, exactly these ids are used and English is added if it was left out.

.PARAMETER RemoteAddress
  IP address or subnet of the test machine, the only one the firewall rule lets in. Empty: no rule.

.PARAMETER ChromeTranslate
  "off" stops Chrome from offering to translate pages, for every user of this machine: the screen
  reader reads the offer. "keep" leaves Chrome as it is. Empty: off.
#>
[CmdletBinding()]
param(
  [string]$BridgeVersion,
  [string]$VoicePort,
  [string]$VoiceName,
  [string]$VoiceLanguages,
  [string]$RemoteAddress,
  [string]$ChromeTranslate,
  # Internal: the elevated second run.
  [switch]$AdminStep,
  [string]$LogFile
)

$ErrorActionPreference = 'Stop'

# Keep this file ASCII: Windows PowerShell 5.1 reads a file without a BOM in the ANSI code page.
$BridgePackage = '@screenreader-speech-capture/bridge'
$BridgeCommand = 'screenreader-speech-capture-bridge'
$VoicePackage = 'text-to-socket-engine'
# Pinned: its DLLs are registered with administrator rights (docs/usage/security.md#the-socket-voice).
$VoiceVersion = '0.0.3'
$MinimumNode = [version]'24.13.1'
$DefaultTcpPort = 4449
$HttpPort = 5151
$PlaywrightPort = 3000
$VoiceHost = '127.0.0.1'
# A setup has one socket voice per language, whatever port they send to, with the id ssc<Language>
# (sscEnglish, sscGerman): JAWS lists the id and reads only the first language of a voice.
# packages/ui/src/lib/core/instructions.ts names the same ids, and its test checks this script.
$VoiceIdPrefix = 'ssc'
# The voice text-to-socket-engine-register makes for itself, and every other ssc<something> name of
# earlier runs (sscVoice, ssc<port>): all are removed, so the screen reader lists only the voices of
# this setup.
$DefaultVoiceId = 'textToSocketVoice'
$FirewallRuleName = 'screenreader-speech-capture'
# A policy, not a setting: Playwright starts Chrome with a new profile each time.
# Installed Chrome, and the Chrome for Testing that Playwright installs as its Chromium.
$ChromePolicyKeys = @(
  'HKLM:\SOFTWARE\Policies\Google\Chrome',
  'HKLM:\SOFTWARE\Policies\Google\Chrome for Testing'
)
$ShortcutName = 'Screenreader speech capture.lnk'
$TokenRoots = @(
  'HKLM:\SOFTWARE\Microsoft\Speech\Voices\Tokens',
  'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Speech\Voices\Tokens'
)
# German and English, on every machine and whatever Windows itself speaks: the two screen readers this
# project is set up for come in those languages, and each lists only voices that carry its own. The
# display language of the machine is added to these, never a replacement for them.
$DefaultVoiceLanguages = @('407', '409')

# The shortcut's icon: packages/ui/src/lib/assets/favicon.svg as an .ico (16, 32, 48 and 256 px,
# PNG entries), because a shortcut can't show an SVG. Make it again when the favicon changes.
$IconBase64 = @'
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
'@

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
  # npm creates its global folder only with the first global install, and every command that looks at
  # global packages before that fails: "ENOENT: no such file or directory, lstat ...\AppData\Roaming\npm".
  $null = New-Item -ItemType Directory -Force -Path (Join-Path $env:APPDATA 'npm')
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

# The TCP port saved in the bridge's config file, or $null (no file, unreadable, no port). Never
# throws: a broken file must not stop the setup.
function Get-SavedTcpPort {
  try {
    $path = Join-Path $env:APPDATA 'screenreader-speech-capture\config.json'
    if (-not (Test-Path -LiteralPath $path)) { return $null }
    $config = Get-Content -LiteralPath $path -Raw -Encoding UTF8 | ConvertFrom-Json
    $port = [int]$config.tcp.port
    if ($port -ge 1 -and $port -le 65535) { return $port }
  } catch {
    return $null
  }
  $null
}

function ConvertTo-Port([string]$Text, [int]$Default) {
  if ($Text -eq '') { $Text = "$Default" }
  $port = 0
  if (-not [int]::TryParse($Text, [ref]$port) -or $port -lt 1 -or $port -gt 65535) {
    throw "'$Text' is not a port (1 to 65535)."
  }
  if (@($HttpPort, $PlaywrightPort) -contains $port) {
    throw "The bridge already uses port $port for something else."
  }
  $port
}

# The name the registered ssc voices share (their names minus the language in parentheses), else the
# default name.
function Get-DefaultVoiceName([int]$Port) {
  try {
    foreach ($key in @(Get-ChildItem -LiteralPath $TokenRoots[0] | Where-Object { $_.PSChildName -imatch '^ssc' })) {
      $name = (Get-ItemProperty -LiteralPath $key.PSPath).'(default)'
      if ("$name" -match '^(.+) \([A-Za-z]+(?: \([^()]*\))?\)$') { return $Matches[1] }
    }
  } catch {
    # Falls through to the default name.
  }
  "Text To Socket ${VoiceHost}:$Port"
}

function ConvertTo-VoiceName([string]$Text, [int]$Port) {
  if ($Text -eq '') { return Get-DefaultVoiceName $Port }
  # The name passes through a .cmd file and rundll32.
  if ($Text -match '["%&|<>^!\\\x00-\x1f]') { throw 'The name must not contain " % & | < > ^ ! or \.' }
  $Text
}

function ConvertTo-Version([string]$Text, [string]$Installed) {
  if ($Text -eq '' -and $Installed) { return $Installed }
  if ($Text -eq '' -or $Text -eq 'newest') {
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

function ConvertTo-ChromeTranslate([string]$Text) {
  if (@('', 'y', 'yes', 'off') -contains $Text) { return 'off' }
  if (@('n', 'no', 'keep') -contains $Text) { return 'keep' }
  throw "'$Text' is neither yes (off) nor no (keep)."
}

# --- Socket voice ----------------------------------------------------------------------------------

# The language ids one view marks the voice with, as SAPI keeps them: "407;409".
function Get-VoiceLanguageIds([string]$Root, [string]$Id) {
  try {
    $stored = (Get-ItemProperty -LiteralPath (Join-Path $Root "$Id\Attributes") -Name Language).Language
  } catch {
    return @()
  }
  @("$stored" -split ';' | ForEach-Object { $_.Trim().ToLower().TrimStart('0') } | Where-Object { $_ })
}

# Whether the voice is there as it should be, in both views. Name, host and port are only compared
# when a name is given (the default voice keeps the name the engine gave it); $Languages is compared
# against what each view marks, so a voice that no screen reader lists counts as missing.
function Test-Voice([string]$Id, [string]$Name, [string]$Port, [string[]]$Languages) {
  foreach ($root in $TokenRoots) {
    $key = Join-Path $root $Id
    if (-not (Test-Path -LiteralPath $key)) { return $false }
    $token = Get-ItemProperty -LiteralPath $key
    if ($Name) {
      if ($token.'(default)' -cne $Name -or $token.Host -ne $VoiceHost -or $token.Port -ne $Port) {
        return $false
      }
    }
    if ($Languages) {
      $marked = Get-VoiceLanguageIds $root $Id
      # Exactly these: a second language in the list is the one JAWS ignores, or the one it stops at.
      if (@($marked).Count -ne @($Languages).Count) { return $false }
      foreach ($language in $Languages) {
        if ($marked -notcontains $language) { return $false }
        if ($language -eq '409') { continue }
        # SAPI reads a voice's name from a value named after the language id. Without it some voice
        # lists show the voice without a name or skip it, so marking the language is not enough.
        if ($token.$language -cne $token.'(default)') { return $false }
      }
    }
  }
  $true
}

# The voices of a setup, one per language: its id (sscEnglish), its display name ("<name> (English)")
# and its language. The id and the label come from the language's English name; two languages with the
# same one (en-US and en-GB) keep their country in it. English names, so the answer matches this
# script's own language on any VM.
function Get-LanguageLabel([string]$Id, [bool]$WithCountry) {
  try {
    $english = [Globalization.CultureInfo]::GetCultureInfo([Convert]::ToInt32($Id, 16)).EnglishName
  } catch {
    return $Id
  }
  if ($WithCountry) { $english } else { ($english -split ' \(')[0] }
}

function Get-VoicePlan([string]$Name, [string[]]$Languages) {
  $short = @{}
  foreach ($language in $Languages) { $short[$language] = Get-LanguageLabel $language $false }
  foreach ($language in $Languages) {
    $label = $short[$language]
    if (@($Languages | Where-Object { $short[$_] -ceq $label }).Count -gt 1) {
      $label = Get-LanguageLabel $language $true
    }
    [pscustomobject]@{
      Language = $language
      Label = $label
      Id = $VoiceIdPrefix + ($label -replace '[^0-9A-Za-z]', '')
      Name = "$Name ($label)"
    }
  }
}

# Everything the script would do for the voices: one voice per language with this address and only
# that language, and no other socket voice left for the screen reader to choose by mistake.
function Test-VoiceSetup([string]$Name, [int]$Port, [string[]]$Languages) {
  $plan = @(Get-VoicePlan $Name $Languages)
  foreach ($voice in $plan) {
    if (-not (Test-Voice $voice.Id $voice.Name $Port @($voice.Language))) { return $false }
  }
  $wanted = @($plan | ForEach-Object { $_.Id })
  if (@(Get-VoiceIds | Where-Object { $wanted -notcontains $_ }).Count -gt 0) { return $false }
  $true
}

# The Windows display language as a hex SAPI language id, or empty when it cannot be read. It only
# adds to $DefaultVoiceLanguages: the voice must carry German and English even on an English Windows,
# where the display language would leave a German screen reader with nothing to list.
function Get-DisplayVoiceLanguage {
  try {
    $lcid = '{0:x}' -f (Get-UICulture).LCID
  } catch {
    return ''
  }
  if ($lcid -eq '0') { '' } else { $lcid }
}

function ConvertTo-VoiceLanguages([string]$Text) {
  $ids = if ($Text -eq '') { @($DefaultVoiceLanguages) + @(Get-DisplayVoiceLanguage) }
         else { @($Text -split '[,\s]+') }
  $ids = @($ids | ForEach-Object { "$_".ToLower().TrimStart('0') } | Where-Object { $_ } |
      Select-Object -Unique)
  foreach ($id in $ids) {
    if ($id -notmatch '^[0-9a-f]{1,4}$') {
      throw "'$id' is not a hex language id, such as 407 for German or 409 for English."
    }
  }
  if ($ids -notcontains '409') { $ids += '409' }   # so an English screen reader still lists the voice
  $ids
}

# "407 German (Germany)": the id, because that is what is typed, and the name, because that is what
# is read. English names, so the answer matches this script's own language on any VM.
function Format-VoiceLanguages([string[]]$Ids) {
  (@($Ids | ForEach-Object {
      try {
        "$_ $([Globalization.CultureInfo]::GetCultureInfo([Convert]::ToInt32($_, 16)).EnglishName)"
      } catch {
        $_
      }
    })) -join ', '
}

# Adds the language ids to a voice, and its name under each of them. $Name empty keeps the name the
# voice already has. register and add-voice write both views, so a view without the voice is skipped
# rather than made up here.
function Set-VoiceLanguage([string]$Id, [string]$Name, [string[]]$Languages) {
  foreach ($root in $TokenRoots) {
    $token = Join-Path $root $Id
    if (-not (Test-Path -LiteralPath $token)) { continue }
    New-ItemProperty -LiteralPath (Join-Path $token 'Attributes') -Name Language -PropertyType String `
      -Value ($Languages -join ';') -Force | Out-Null
    foreach ($language in $Languages) {
      if ($language -eq '409') { continue }   # the engine already named the voice in English
      $voiceName = if ($Name) { $Name } else { (Get-ItemProperty -LiteralPath $token).'(default)' }
      New-ItemProperty -LiteralPath $token -Name $language -PropertyType String -Value $voiceName -Force | Out-Null
    }
  }
}

# Marks one voice, when it isn't marked yet. Needs administrator rights (HKLM).
function Repair-VoiceLanguage([string]$Id, [string]$Name, [string]$Port, [string[]]$Languages) {
  if (Test-Voice $Id $Name $Port $Languages) { return }
  Set-VoiceLanguage $Id $Name $Languages
  if (-not (Test-Voice $Id $Name $Port $Languages)) {
    throw "The voice $Id could not be marked as $(Format-VoiceLanguages $Languages)."
  }
  Add-Report 'done' "marked the voice $Id as $(Format-VoiceLanguages $Languages)"
}

# Runs one of the engine's .cmd files and returns what it printed. It shows errors in a message box
# and gives no usable exit code, so the caller must check the registry afterwards; keeping the output
# is what tells a command that did nothing apart from one that was never there.
function Invoke-VoiceCommand([string]$Name, [string]$Arguments) {
  $path = Join-Path (Get-NpmPrefix) "$Name.cmd"
  if (-not (Test-Path -LiteralPath $path)) {
    throw "$Name is not installed for the account running this: $path is missing. Install $VoicePackage as this user, or run the setup from the account that owns the npm install."
  }
  $out = [IO.Path]::GetTempFileName()
  try {
    $start = New-Object Diagnostics.ProcessStartInfo
    $start.FileName = $env:ComSpec
    # The whole line stays in one pair of quotes for cmd.exe /c, so the .cmd can be redirected.
    $start.Arguments = "/d /s /c `"`"$path`" $Arguments > `"$out`" 2>&1`""
    $start.UseShellExecute = $false
    $process = [Diagnostics.Process]::Start($start)
    if (-not $process.WaitForExit(120000)) {
      & taskkill.exe /T /F /PID $process.Id | Out-Null
      throw "$Name did not finish within two minutes (is an error message box open?)."
    }
    @(Get-Content -LiteralPath $out -ErrorAction SilentlyContinue | ForEach-Object { "$_".Trim() } |
        Where-Object { $_ }) -join ' | '
  } finally {
    Remove-Item -LiteralPath $out -ErrorAction SilentlyContinue
  }
}

function Install-Voice([string]$Name, [int]$Port, [string[]]$Languages) {
  # One voice per language, whatever the port: a screen reader lists the id, and JAWS lists a voice
  # only for the first language it carries, so each voice is marked with one language. The port
  # lives in the voice's display name.
  $plan = @(Get-VoicePlan $Name $Languages)
  $needEngine = @(Get-VoiceIds | Where-Object { Test-Voice $_ }).Count -eq 0
  $missing = @($plan | Where-Object { -not (Test-Voice $_.Id $_.Name $Port) })

  if ($needEngine -or $missing.Count -gt 0) {
    if (-not (Test-Path -LiteralPath (Join-Path (Get-NpmPrefix) "$VoicePackage-register.cmd"))) {
      Invoke-Npm @('install', '-g', "$VoicePackage@$VoiceVersion") | Out-Host
    }
    if ($needEngine) {
      # Only when no voice is there at all: this is what proves the engine's COM class is registered,
      # and register also makes a voice of its own, which Remove-ExtraVoices drops again.
      $said = Invoke-VoiceCommand "$VoicePackage-register" ''
      if (-not (Test-Voice $DefaultVoiceId)) { throw "The socket voice engine is not registered. $said" }
      Add-Report 'done' 'installed and registered the socket voice engine'
    }
    foreach ($voice in $missing) {
      $said = Invoke-VoiceCommand "$VoicePackage-add-voice" "$($voice.Id) `"$($voice.Name)`" $VoiceHost $Port voice=$($voice.Id)"
      if (-not (Test-Voice $voice.Id $voice.Name $Port)) {
        throw "The voice '$($voice.Name)' ($($voice.Id)) is not registered in both the 64-bit and the 32-bit view. $said"
      }
      Add-Report 'done' "added the voice '$($voice.Name)' ($($voice.Id)), which sends to ${VoiceHost}:$Port"
    }
  }

  Remove-ExtraVoices @($plan | ForEach-Object { $_.Id })

  # After adding the voices, because register and add-voice both write a voice as English only:
  # add-voice has no language argument, so each voice's language is a registry edit on top of it.
  foreach ($voice in $plan) { Repair-VoiceLanguage $voice.Id $voice.Name $Port @($voice.Language) }
}

# The voice ids this script names: the engine's own voice and the ssc<something> names of earlier
# runs. Both views are read, because a voice can be registered in only one of them - and a name found
# in one view only is still offered to the screen readers that use it.
function Get-VoiceIds {
  $ids = @()
  foreach ($root in $TokenRoots) {
    try {
      $ids += @(Get-ChildItem -LiteralPath $root | ForEach-Object { $_.PSChildName } |
          Where-Object { $_ -ceq $DefaultVoiceId -or $_ -imatch '^ssc' })
    } catch {
      # A view without the token store says nothing; the other one is read as well.
    }
  }
  @($ids | Select-Object -Unique)
}

# Drops every socket voice that is not in $Keep, so the screen reader's lists hold only the voices of
# this setup. The others send somewhere else than the bridge listens, or carry the wrong languages,
# and a voice picked by mistake captures nothing, silently. Only the names above are touched: a voice someone registered by hand under another
# id stays. Needs administrator rights (HKLM).
# Whether a voice token stands in either view. Test-Voice cannot answer this: it wants the voice in
# both views, so a voice left in only one of them would read as "not registered" here.
function Test-VoiceAnywhere([string]$Id) {
  foreach ($root in $TokenRoots) {
    if (Test-Path -LiteralPath (Join-Path $root $Id)) { return $true }
  }
  $false
}

function Remove-ExtraVoices([string[]]$Keep) {
  foreach ($extra in @(Get-VoiceIds | Where-Object { $Keep -notcontains $_ })) {
    $said = Invoke-VoiceCommand "$VoicePackage-remove-voice" $extra
    if (-not (Test-VoiceAnywhere $extra)) {
      Add-Report 'done' "removed the voice $extra, which is not one of this setup's voices"
      continue
    }
    # A voice left from an earlier port costs nothing but the choice of it, and closing the screen
    # reader usually frees the token for the next run. So report, never fail a working setup over it.
    $detail = if ($said) { " The command said: $said" } else { ' The command printed nothing.' }
    Add-Report 'warning' ("the voice $extra is still registered; it is not one of this setup's voices. " +
      "Remove it with: $VoicePackage-remove-voice $extra.$detail")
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

# --- Chrome ----------------------------------------------------------------------------------------

# Whether the policy already turns the offer to translate off in every browser of $ChromePolicyKeys.
# Only reads.
function Test-ChromeTranslateOff {
  foreach ($key in $ChromePolicyKeys) {
    try {
      $policy = Get-ItemProperty -LiteralPath $key -Name TranslateEnabled -ErrorAction Stop
    } catch {
      return $false
    }
    if ($policy.TranslateEnabled -ne 0) { return $false }
  }
  $true
}

# Needs administrator rights (HKLM). Other policies under the keys stay as they are.
function Disable-ChromeTranslate {
  if (Test-ChromeTranslateOff) { return }
  foreach ($key in $ChromePolicyKeys) {
    # Only when missing: -Force on an existing key would empty it.
    if (-not (Test-Path -LiteralPath $key)) { New-Item -Path $key -Force | Out-Null }
    New-ItemProperty -LiteralPath $key -Name TranslateEnabled -PropertyType DWord -Value 0 -Force | Out-Null
  }
  Add-Report 'done' ("turned off Chrome's offer to translate, for every user (restart Chrome). To undo it: " +
    'vm-setup.md#chromes-offer-to-translate')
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

function Save-TcpPort([string]$Bridge, [int]$Port, $Saved) {
  if ($Saved -eq $Port) {
    Add-Report 'unchanged' "the bridge already listens for the voice on port $Port (config file)"
    return
  }
  & $Bridge --tcp-port $Port --save-config | Out-Host
  if ($LASTEXITCODE -ne 0) { throw "Saving the TCP port failed (exit code $LASTEXITCODE)." }
  Add-Report 'done' "the bridge listens for the voice on port $Port (config file)"
}

# Writes the icon file, only if it is missing or differs. Returns its path.
function Save-Icon {
  $path = Join-Path $env:LOCALAPPDATA 'screenreader-speech-capture\shortcut.ico'
  $bytes = [Convert]::FromBase64String($IconBase64)
  if ((Test-Path -LiteralPath $path) -and
    [Convert]::ToBase64String([IO.File]::ReadAllBytes($path)) -ceq [Convert]::ToBase64String($bytes)) {
    return $path
  }
  New-Item -ItemType Directory -Force -Path (Split-Path $path) | Out-Null
  [IO.File]::WriteAllBytes($path, $bytes)
  Add-Report 'done' "wrote the shortcut's icon to $path"
  $path
}

function Set-Shortcut([string]$Bridge) {
  $path = Join-Path ([Environment]::GetFolderPath('Desktop')) $ShortcutName
  $target = Join-Path $env:SystemRoot 'System32\cmd.exe'
  # /k keeps the window open, so an error stays readable.
  $arguments = "/s /k `"`"$Bridge`"`""
  $icon = "$(Save-Icon),0"
  $shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut($path)
  if ((Test-Path -LiteralPath $path) -and $shortcut.TargetPath -eq $target -and
    $shortcut.Arguments -eq $arguments -and $shortcut.IconLocation -eq $icon) {
    Add-Report 'unchanged' "the desktop shortcut exists"
    return
  }
  $shortcut.TargetPath = $target
  $shortcut.Arguments = $arguments
  $shortcut.IconLocation = $icon
  $shortcut.WorkingDirectory = $env:USERPROFILE
  $shortcut.Description = 'Starts the screen reader speech capture bridge'
  $shortcut.Save()
  Add-Report 'done' "wrote the desktop shortcut '$ShortcutName'"
}

# --- Elevated run ----------------------------------------------------------------------------------

function Invoke-AdminWork([string]$Name, [int]$Port, [string]$Address, [string[]]$Languages, [string]$Translate) {
  Install-Voice $Name $Port $Languages
  if ($Address) { Add-FirewallRule $Address }
  if ($Translate -eq 'off') { Disable-ChromeTranslate }
}

function Start-AdminStep([string]$Name, [int]$Port, [string]$Address, [string[]]$Languages, [string]$Translate) {
  if (-not $PSCommandPath) { throw 'Save this script to a file and run the file.' }
  $log = [IO.Path]::GetTempFileName()
  $arguments = "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`" -AdminStep " +
    "-VoicePort $Port -VoiceName `"$Name`" -VoiceLanguages `"$($Languages -join ',')`" " +
    "-ChromeTranslate $Translate -LogFile `"$log`""
  if ($Address) { $arguments += " -RemoteAddress $Address" }
  Write-Host 'Asking for administrator rights (socket voice, firewall, Chrome policy)...'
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
    Invoke-AdminWork $VoiceName ([int]$VoicePort) $RemoteAddress (ConvertTo-VoiceLanguages $VoiceLanguages) $ChromeTranslate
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

  # A second run proposes what is there, so Enter changes nothing.
  $savedPort = Get-SavedTcpPort
  $installed = Get-InstalledBridgeVersion
  if ($savedPort -or $installed) {
    $found = @()
    if ($savedPort) { $found += "TCP port $savedPort" }
    if ($installed) { $found += "bridge $installed" }
    Write-Host "Found an earlier setup: $($found -join ', '). Enter keeps what is shown in [brackets]."
  }
  $defaultPort = if ($savedPort) { $savedPort } else { $DefaultTcpPort }
  $port = Read-Setting $PSBoundParameters.ContainsKey('VoicePort') $VoicePort `
    "Socket voice port [$defaultPort]" { param($t) ConvertTo-Port $t $defaultPort }
  $defaultName = Get-DefaultVoiceName $port
  $name = Read-Setting $PSBoundParameters.ContainsKey('VoiceName') $VoiceName `
    "Socket voice name, each voice adds its language [$defaultName]" { param($t) ConvertTo-VoiceName $t $port }
  $defaultLanguages = ConvertTo-VoiceLanguages ''
  $languages = Read-Setting $PSBoundParameters.ContainsKey('VoiceLanguages') $VoiceLanguages `
    "Languages to make a voice for [$(Format-VoiceLanguages $defaultLanguages)]" `
    { param($t) ConvertTo-VoiceLanguages $t }
  $versionPrompt = if ($installed) { "Bridge version [installed $installed; 'newest' updates]" } else { 'Bridge version [newest]' }
  $version = Read-Setting $PSBoundParameters.ContainsKey('BridgeVersion') $BridgeVersion `
    $versionPrompt { param($t) ConvertTo-Version $t $installed }
  $address = Read-Setting $PSBoundParameters.ContainsKey('RemoteAddress') $RemoteAddress `
    'IP address or subnet of the test machine, for the firewall [empty: no rule]' { param($t) ConvertTo-Address $t }
  # Nothing to ask when it is off already.
  $translateOff = Test-ChromeTranslateOff
  $translate = if ($translateOff -and -not $PSBoundParameters.ContainsKey('ChromeTranslate')) { 'off' } else {
    Read-Setting $PSBoundParameters.ContainsKey('ChromeTranslate') $ChromeTranslate `
      'Stop Chrome from offering to translate pages, for every user of this machine? The screen reader reads the offer (Y/n)' `
      { param($t) ConvertTo-ChromeTranslate $t }
  }

  Install-Bridge $version
  $bridge = Join-Path (Get-NpmPrefix) "$BridgeCommand.cmd"
  $canSave = (& $bridge --help | Out-String).Contains('--save-config')
  if (-not $canSave -and $port -ne $DefaultTcpPort) {
    throw "Bridge $version can't store the TCP port (--save-config). Choose a newer version, or port $DefaultTcpPort."
  }

  # Includes the languages: a voice that no screen reader lists is not set up, and without this the
  # script would call it registered and never ask for the rights to mark it.
  $needVoice = -not (Test-VoiceSetup $name $port $languages)
  $needRule = $address -and -not (Test-FirewallRule $address)
  if (-not $needVoice) { Add-Report 'unchanged' 'the socket voice is registered' }
  if ($address -and -not $needRule) { Add-Report 'unchanged' "the firewall lets $address reach port $HttpPort" }
  $needPolicy = $translate -eq 'off' -and -not $translateOff
  if ($translateOff) { Add-Report 'unchanged' "Chrome's offer to translate is off" }
  if ($needVoice -or $needRule -or $needPolicy) {
    if ($elevated) { Invoke-AdminWork $name $port $address $languages $translate }
    else { Start-AdminStep $name $port $address $languages $translate }
  }
  Show-BlockRules

  if ($canSave) {
    Save-TcpPort $bridge $port $savedPort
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
Write-Host '  - Install NVDA or JAWS and select the socket voice of the screen reader''s language:'
foreach ($voice in @(Get-VoicePlan $name $languages)) {
  Write-Host "      $($voice.Label): NVDA lists '$($voice.Name)', JAWS '$($voice.Id)'"
}
Write-Host '    In JAWS, select the voice of each language of the voice profile. Restart the screen reader'
Write-Host '    to read a change; run this script again with -VoiceLanguages for another language.'
Write-Host "  - Check from the test machine: curl http://<vm-ip>:$HttpPort/api/v1/status"
Write-Host '  - Prepare the VM: auto-logon, no lock screen, 100 % scaling, no notifications, and start'
Write-Host '    the bridge and the screen reader at sign-in.'
Write-Host 'https://github.com/TimoSto/screenreader-speech-capture/blob/main/docs/usage/vm-setup.md'
