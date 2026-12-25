# COM server

**tl;dr:** `TextToSocketEngine.dll` is a classic ATL in-process COM server. It exports the four
standard COM entry points plus two custom ones (`addVoiceW`, `removeVoiceW`). `regsvr32` makes it
known to COM; it does **not** make it a voice. That is the job of [voice registration](voice-registration.md).

Source: `TextToSocketEngine.cpp`, `.def`, `.idl`, `ttsengobj.h`, `ttsengobj.rgs`.

## Background: DLL and COM

**tl;dr:** A DLL is code loaded into a process at runtime. COM is the standard that lets one
program create and use an object from a DLL knowing only its ID and interface.

**DLL (Dynamic-Link Library).** A file of compiled code (`.dll`) that a program loads at runtime
instead of having the code built in. It lists exported functions, which the loader finds by name.
Many programs can share one DLL. It runs **inside the process that loaded it**; it is not a
separate program.

**COM (Component Object Model).** Microsoft's binary standard for objects that other programs can
use without knowing how they were written:

- **Interfaces:** a fixed table of function pointers, such as `ISpTTSEngine` with `Speak` and
  `GetOutputFormat`. Callers use only the interface, never the class.
- **GUIDs:** every class (CLSID) and interface (IID) has a unique ID.
- **Registry lookup:** `HKCR\CLSID\{guid}\InprocServer32` holds the path of the DLL that implements
  the class. A caller does `CoCreateInstance(CLSID)`. Windows reads the registry, loads that DLL,
  calls its exported `DllGetClassObject` and returns an object. The caller needs no header, link
  or file path.

```mermaid
flowchart LR
    accTitle: From CoCreateInstance to Speak
    accDescr: JAWS asks COM for the engine's class id, the registry gives the DLL path, Windows loads the DLL, the DLL's class factory creates the engine object, and JAWS calls Speak on it.
    A["JAWS: CoCreateInstance(CLSID)"] --> B["Registry: CLSID → DLL path"]
    B --> C["Windows loads TextToSocketEngine.dll"]
    C --> D["DllGetClassObject → CTTSEngObj"]
    D --> E["JAWS calls ISpTTSEngine::Speak"]
```

In this engine:

- `regsvr32` calls the DLL's `DllRegisterServer`, which writes the CLSID → path registry entry
  ([below](#what-regsvr32-writes)).
- SAPI finds the voice's CLSID in the voice token and creates our class that way, then calls
  `Speak` through the interface. Our code runs inside the screen reader's process.
- ATL, the C++ template library the engine uses, generates most of the COM boilerplate: reference
  counting, class factory and registration.

## Exports

**tl;dr:** Four standard COM exports, marked `PRIVATE` so no import library is made, and two helper
functions that `rundll32` can call.

`TextToSocketEngine.def`:

| Export | Standard? | Implementation |
|---|---|---|
| `DllGetClassObject` | COM | `_Module.GetClassObject(...)`: returns the ATL class factory for `CTTSEngObj` |
| `DllCanUnloadNow` | COM | `S_OK` when `_Module.GetLockCount() == 0` |
| `DllRegisterServer` | COM (`regsvr32`) | `_Module.RegisterServer(TRUE)` |
| `DllUnregisterServer` | COM (`regsvr32 /u`) | `_Module.UnregisterServer(TRUE)` |
| `addVoiceW` | custom | creates a voice, see [Voice registration](voice-registration.md) |
| `removeVoiceW` | custom | removes a voice |

`rundll32 X.dll,addVoice` resolves `addVoice` to the exported `addVoiceW` because `rundll32` tries
the `W` suffix for the Unicode entry point *(inferred; the scripts depend on it)*. The signature
`void CALLBACK f(HWND, HINSTANCE, LPWSTR cmdLine, int)` is the `rundll32` contract: the whole rest of
the command line arrives as **one string**, which the code splits with `CommandLineToArgvW`.

### DLL lifetime

`DllMain` calls `_Module.Init(ObjectMap, hInstance, &LIBID_TEXTTOSOCKETTTSENGLib)` on process attach
and `_Module.Term()` on detach. `_Module` is the global `CComModule` that ATL requires (the name must
not change, see the comment in `stdafx.h`). `BEGIN_OBJECT_MAP` lists exactly one class:
`CLSID_TextToSocketEngine → CTTSEngObj`.

```mermaid
flowchart TD
    accTitle: The DLL's lifetime
    accDescr: Loading the DLL initializes its module. After that, CoCreateInstance creates an engine object and starts Winsock, CoFreeUnusedLibraries asks whether the lock count is zero, and a process exit or unload terminates the module.
    A["Process loads DLL"] --> B["DllMain(PROCESS_ATTACH)<br/>_Module.Init(ObjectMap, ...)"]
    B --> C{"Caller"}
    C -->|"CoCreateInstance"| D["DllGetClassObject<br/>→ class factory for CTTSEngObj"]
    D --> E["new CTTSEngObj<br/>FinalConstruct: WSAStartup"]
    C -->|"CoFreeUnusedLibraries"| F["DllCanUnloadNow<br/>lock count == 0 ?"]
    C -->|"process exit / unload"| G["DllMain(PROCESS_DETACH)<br/>_Module.Term()"]
```

## The COM class

**tl;dr:** `CTTSEngObj` is a free-threaded-capable ATL object implementing two interfaces; SAPI
talks to it only through those.

`ttsengobj.h`:

- `CComObjectRootEx<CComMultiThreadModel>`: thread-safe reference counting. Registered with
  `ThreadingModel = Both`, so it can live in an STA or MTA. Note that the class itself adds **no
  locking** around its own state (the socket), see [Quirks](quirks.md#no-locking-around-the-socket).
- `CComCoClass<CTTSEngObj, &CLSID_TextToSocketEngine>`: ties the class to its CLSID and gives it a
  class factory.
- `ISpTTSEngine`: `Speak` and `GetOutputFormat`, see [Speaking](speak-and-tcp.md).
- `ISpObjectWithToken`: `SetObjectToken` / `GetObjectToken`, implemented with the SAPI helpers
  `SpGenericSetObjectToken` / `SpGenericGetObjectToken`. This is how the engine learns **which voice
  token it is serving**, and therefore which host and port to use.
- `DECLARE_REGISTRY_RESOURCEID(IDR_TEXTTOSOCKETENGINE)`: the registry script to run on registration is
  the `REGISTRY` resource with id 101 (the `.rgs`, embedded by `resource.rc`).
- `DECLARE_PROTECT_FINAL_CONSTRUCT()`: guards the ref count while `FinalConstruct` runs.

## The type library

**tl;dr:** The `.idl` exists mainly to generate the CLSID constant and the type library that ATL
registers. It declares no custom interfaces.

`TextToSocketEngine.idl` imports `sapiddk.idl` (for `ISpTTSEngine`) and declares:

| Thing | GUID |
|---|---|
| Type library `TEXTTOSOCKETTTSENGLib` v1.0 | `23A904F5-AE2A-496A-9026-E10B23762817` |
| coclass `TextToSocketEngine` | `57A5A4F1-85EA-4A9A-ADFB-AFBA4F3AC649` |

`midl` turns this into `TextToSocketEngine.h` (declares `CLSID_TextToSocketEngine`,
`LIBID_TEXTTOSOCKETTTSENGLib`), `TextToSocketEngine_i.c` (the GUID definitions) and
`TextToSocketEngine.tlb` (embedded as resource `1 TYPELIB`). The coclass lists `ISpTTSEngine` as the
default interface and `ISpObjectWithToken` as the second one.

## What `regsvr32` writes

**tl;dr:** A ProgID and a CLSID entry under `HKEY_CLASSES_ROOT` pointing at the DLL path, plus the
type library registration. No SAPI keys.

`regsvr32 /s TextToSocketEngine.dll` loads the DLL and calls `DllRegisterServer`, which runs
`_Module.RegisterServer(TRUE)`. `TRUE` means "also register the type library". ATL runs
`ttsengobj.rgs`, where `%MODULE%` is replaced with the DLL's full path:

```
HKCR
  TextToSocketEngine.TextToSocketEngine.1            "TextToSocketEngine Class"
      CLSID = {57A5A4F1-85EA-4A9A-ADFB-AFBA4F3AC649}
  TextToSocketEngine.TextToSocketEngine              "TextToSocketEngine Class"
      CLSID    = {57A5A4F1-...}
      CurVer   = TextToSocketEngine.TextToSocketEngine.1
  CLSID\{57A5A4F1-85EA-4A9A-ADFB-AFBA4F3AC649}       (ForceRemove: rewritten each time)
      ProgID                    = TextToSocketEngine.TextToSocketEngine.1
      VersionIndependentProgID  = TextToSocketEngine.TextToSocketEngine
      InprocServer32            = <full path to the DLL>
          ThreadingModel        = Both
      TypeLib                   = {23A904F5-AE2A-496A-9026-E10B23762817}
```

Admin rights are needed because `HKCR` writes go to `HKLM\Software\Classes`. Unregistering reverses
this (`ForceRemove` on the CLSID key; `NoRemove CLSID` keeps the parent).

```mermaid
sequenceDiagram
    accTitle: What regsvr32 does
    accDescr: The register script runs regsvr32, which loads the DLL and calls its DllRegisterServer. ATL then writes the program ids, the class id and the DLL path to the registry, registers the type library, and success is returned.
    participant U as register.cmd
    participant R as regsvr32
    participant D as TextToSocketEngine.dll
    participant ATL as ATL CComModule
    participant Reg as Registry
    U->>R: regsvr32 /s TextToSocketEngine.dll
    R->>D: LoadLibrary + GetProcAddress("DllRegisterServer")
    D->>ATL: _Module.RegisterServer(TRUE)
    ATL->>D: load REGISTRY resource 101 (ttsengobj.rgs)
    ATL->>Reg: write ProgIDs, CLSID, InprocServer32 = %MODULE%
    ATL->>D: load TYPELIB resource 1
    ATL->>Reg: RegisterTypeLib (LIBID 23A904F5...)
    D-->>R: S_OK
```

`register.cmd` loops over `%~dp0\TextToSocketEngine*.dll`, so the DLL file may carry a suffix
(for example a version or architecture) and still be found.
