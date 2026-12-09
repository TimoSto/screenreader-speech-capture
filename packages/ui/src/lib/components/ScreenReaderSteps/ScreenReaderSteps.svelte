<script lang="ts">
  import ExternalLink from '#lib/components/ExternalLink/ExternalLink.svelte';
  import { DEFAULT_TCP_PORT, voiceSetup } from '#lib/core/instructions.js';
  import { docsUrl } from '#lib/core/setup.js';

  type Props = {
    /** Where the bridge listens for speech; `null` until known (the default address is named). */
    tcp: { host: string; port: number } | null;
    version: string | null;
  };

  let { tcp, version }: Props = $props();

  const voice = $derived(voiceSetup(tcp ?? { host: '127.0.0.1', port: DEFAULT_TCP_PORT }));
  const jawsChoice = $derived(voice.voices.map((v) => `${v.id} for ${v.language}`).join(', '));
  const docs = (path: string) => docsUrl(version, path);
</script>

<div class="prose">
  <p>Select the socket voice of the language your screen reader speaks:</p>
  <ul>
    {#each voice.voices as v (v.id)}
      <li>
        {v.language}: NVDA lists it as <strong>{v.name}</strong>, JAWS as <strong>{v.id}</strong>.
      </li>
    {/each}
  </ul>

  <p>
    The socket voice is silent. On a machine where you rely on speech, create a separate profile
    first and select the voice only there.
  </p>

  <h3>NVDA</h3>
  <ol>
    <li>Open the NVDA menu (NVDA+N) → Preferences → Settings… → Speech.</li>
    <li>Under Synthesizer, choose Change… → Microsoft Speech API version 5 → OK.</li>
    <li>Under Voice, select the voice of NVDA's language from the list above.</li>
  </ol>

  <h3>JAWS</h3>
  <ol>
    <li>Open JAWS → Options → Voices → Voice Adjustment….</li>
    <li>
      Create or select a voice profile and set its Synthesizer to SAPI 5 (the label can differ
      between JAWS versions).
    </li>
    <li>
      Select the voice of each language the profile lists ({jawsChoice}), apply them to all contexts
      and save the profile.
    </li>
    <li>
      In Settings Center (Insert+F2), turn off <em>Detect Language Changes</em>, or web pages are
      read by another voice.
    </li>
  </ol>

  <ul class="more">
    <li>
      <ExternalLink href={docs('usage/vm-setup.md#before-you-select-the-socket-voice')}>
        Create the profile, and get an audible voice back
      </ExternalLink>
    </li>
    <li>
      <ExternalLink href={docs('usage/vm-setup.md#a-voice-for-each-language')}>
        JAWS in German or another language doesn't list the voice
      </ExternalLink>
    </li>
    <li>
      <ExternalLink href={docs('usage/vm-setup.md#prepare-the-vm')}>
        Prepare the VM for CI
      </ExternalLink>
    </li>
    <li>
      <ExternalLink href={docs('usage/vm-setup.md#screen-reader-licensing')}>
        Screen reader licensing
      </ExternalLink>
    </li>
  </ul>
</div>
