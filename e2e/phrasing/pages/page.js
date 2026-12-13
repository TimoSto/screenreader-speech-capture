// The behaviour of the phrasing pages (e2e/phrasing/README.md). The texts come from the page's
// data-* attributes, so the English and the German page share this script.
const $ = (id) => document.getElementById(id);

$('toggle').addEventListener('click', (event) => {
  const button = event.currentTarget;
  button.setAttribute('aria-pressed', String(button.getAttribute('aria-pressed') !== 'true'));
});

$('disclosure').addEventListener('click', (event) => {
  const button = event.currentTarget;
  const expanded = button.getAttribute('aria-expanded') === 'true';
  button.setAttribute('aria-expanded', String(!expanded));
  $('disclosure-panel').hidden = expanded;
});

$('menu-button').addEventListener('click', (event) => {
  const button = event.currentTarget;
  const expanded = button.getAttribute('aria-expanded') === 'true';
  button.setAttribute('aria-expanded', String(!expanded));
  $('menu').hidden = expanded;
});

$('status-button').addEventListener('click', (event) => {
  $('status').textContent = event.currentTarget.dataset.message;
});

$('alert-button').addEventListener('click', (event) => {
  $('alert').textContent = event.currentTarget.dataset.message;
});

$('submit').addEventListener('click', (event) => {
  event.preventDefault();
  const email = $('email');
  email.setAttribute('aria-invalid', 'true');
  $('email-error').textContent = event.currentTarget.dataset.message;
  email.focus();
});

$('dialog-button').addEventListener('click', () => $('dialog').showModal());
$('dialog-close').addEventListener('click', () => $('dialog').close());

// Tabs: arrows move between them, as the APG pattern does.
const tabs = [...document.querySelectorAll('[role="tab"]')];
for (const tab of tabs) {
  tab.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    const step = event.key === 'ArrowRight' ? 1 : -1;
    const next = tabs[(tabs.indexOf(tab) + step + tabs.length) % tabs.length];
    for (const other of tabs) {
      const selected = other === next;
      other.setAttribute('aria-selected', String(selected));
      other.tabIndex = selected ? 0 : -1;
      $(other.getAttribute('aria-controls')).hidden = !selected;
    }
    next.focus();
    event.preventDefault();
  });
}

// The switch toggles on click and Space.
$('switch').addEventListener('click', (event) => {
  const control = event.currentTarget;
  control.setAttribute('aria-checked', String(control.getAttribute('aria-checked') !== 'true'));
});
$('switch').addEventListener('keydown', (event) => {
  if (event.key !== ' ') return;
  event.preventDefault();
  event.currentTarget.click();
});

$('mixed').indeterminate = true;
