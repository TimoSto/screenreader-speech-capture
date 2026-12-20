# Security Policy

## Supported Versions

We only patch the latest versions of both *@screenreader-speech-capture/bridge* and *@screenreader-speech-capture/client*.

## Reporting a Vulnerability

Please don't open a public issue. [Report the vulnerability privately](https://github.com/TimoSto/screenreader-speech-capture/security/advisories/new)
(Security tab → "Report a vulnerability").

## Known and Accepted Risks

The bridge is meant for isolated test VMs and networks. These are by design, not vulnerabilities:

- There is no authentication and no encryption. Whoever reaches port 5151 has full control of the VM.
- Recorded speech can contain secrets.
- Any program on the VM can send fake speech to port 4449.
- The third-party socket voice (DLLs installed with administrator rights) is not reviewed by this
  project.

[Security](docs/usage/security.md) explains these and the other known limits.
