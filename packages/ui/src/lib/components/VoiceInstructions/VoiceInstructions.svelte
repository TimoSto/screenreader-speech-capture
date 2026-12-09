<script lang="ts">
  import CommandBlock from '#lib/components/CommandBlock/CommandBlock.svelte';
  import ExternalLink from '#lib/components/ExternalLink/ExternalLink.svelte';
  import { DEFAULT_TCP_PORT, INSTALL_VOICE, voiceSetup } from '#lib/core/instructions.js';
  import { docsUrl } from '#lib/core/setup.js';

  type Props = {
    /** Where the bridge listens for speech; `null` until known (the defaults are shown). */
    tcp: { host: string; port: number } | null;
    version: string | null;
    onCopy: (text: string) => Promise<boolean>;
  };

  let { tcp, version, onCopy }: Props = $props();

  const voice = $derived(voiceSetup(tcp ?? { host: '127.0.0.1', port: DEFAULT_TCP_PORT }));
  const docs = (path: string) => docsUrl(version, path);
</script>

<div class="prose">
  <p>On the bridge's machine, in an <strong>administrator</strong> prompt:</p>
  <CommandBlock label="the install commands" text={INSTALL_VOICE} {onCopy} />
  <p>
    Then make the voices this setup uses, in the same prompt: one per language of the screen reader
    ({voice.voices.map((v) => v.id).join(', ')}), because JAWS lists a voice only for the first
    language it carries. They send to where this bridge listens, and the voice <code>register</code> made
    is dropped, so the screen reader's lists hold only these.
  </p>
  <CommandBlock label="the voice commands" text={voice.commands} {onCopy} />
  <ul class="more">
    <li>
      <ExternalLink href={docs('usage/vm-setup.md#check-the-installation')}>
        Check that the voice is installed
      </ExternalLink>
    </li>
    <li>
      <ExternalLink href={docs('usage/troubleshooting.md#speech')}>
        The voice is not listed
      </ExternalLink>
    </li>
    <li>
      <ExternalLink href={docs('usage/vm-setup.md#more-voices--other-ports')}>
        More voices, and removing them
      </ExternalLink>
    </li>
  </ul>
</div>
