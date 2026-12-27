// A demo with DELIBERATE accessibility bugs, each next to its fix: README.md explains them.
// `index.html` has the bugs, `index.html?fixed` doesn't.
const fixed = new URLSearchParams(location.search).has('fixed');

const byId = (id) => document.getElementById(id);
const toast = byId('toast');

function element(tag, properties) {
  return Object.assign(document.createElement(tag), properties);
}

const note = byId('demo-note');
note.append(
  fixed
    ? 'Demo page, version without the bugs. '
    : 'Demo page with deliberate accessibility bugs. ',
  element('a', {
    href: fixed ? '?' : '?fixed',
    textContent: fixed ? 'Show the version with bugs' : 'Show the version without',
  }),
);

// --- Bug 1: the second remove button has the name of the first, copied with its markup ------------

const removeButtons = document.querySelectorAll('.remove');
if (fixed) removeButtons[1].setAttribute('aria-label', 'Remove paper filters');

for (const button of removeButtons) {
  button.addEventListener('click', () => {
    button.closest('li').remove();
    byId('cart').focus();
  });
}

// --- Bug 2: the delivery select shows the highlighted option with a CSS class only ---------------

const delivery = byId('delivery');
const list = byId('delivery-options');
const options = [...list.children];
let active = 0;

function highlight(index) {
  active = Math.min(Math.max(index, 0), options.length - 1);
  options.forEach((option, i) => option.classList.toggle('active', i === active));
  // The focus stays on the combobox: only this tells the screen reader which option is highlighted.
  if (fixed) delivery.setAttribute('aria-activedescendant', options[active].id);
}

function openList() {
  list.hidden = false;
  delivery.setAttribute('aria-expanded', 'true');
  highlight(options.findIndex((option) => option.ariaSelected === 'true'));
}

function closeList() {
  list.hidden = true;
  delivery.setAttribute('aria-expanded', 'false');
  delivery.removeAttribute('aria-activedescendant');
}

function choose(index) {
  options.forEach((option, i) => option.setAttribute('aria-selected', String(i === index)));
  delivery.textContent = options[index].textContent;
  closeList();
}

delivery.addEventListener('click', () => (list.hidden ? openList() : closeList()));
delivery.addEventListener('blur', closeList);
delivery.addEventListener('keydown', (event) => {
  const open = !list.hidden;
  const actions = {
    ArrowDown: () => (open ? highlight(active + 1) : openList()),
    ArrowUp: () => (open ? highlight(active - 1) : openList()),
    Enter: () => (open ? choose(active) : openList()),
    ' ': () => (open ? choose(active) : openList()),
    Escape: closeList,
  };
  if (!(event.key in actions)) return;
  event.preventDefault();
  actions[event.key]();
});
options.forEach((option, index) => {
  option.addEventListener('mousedown', (event) => event.preventDefault()); // keeps the focus
  option.addEventListener('click', () => choose(index));
});

// --- Bug 3: "Add gift message" is a div that looks like a button, and Tab skips it ----------------

// With its role it is a button to axe and to Playwright too. The fix: a real button.
const giftButton = fixed
  ? element('button', { type: 'button' })
  : element('div', { role: 'button', className: 'button' });
giftButton.textContent = 'Add gift message';
byId('gift').append(giftButton);

giftButton.addEventListener('click', () => {
  const message = element('textarea', { id: 'gift-message', rows: 3 });
  const label = element('label', { htmlFor: message.id, textContent: 'Gift message' });
  giftButton.replaceWith(label, message);
  message.focus();
});

// --- Bug 4: the voucher's error goes to the toast, which is behind the modal dialog --------------

const dialog = byId('voucher-dialog');
const code = byId('code');

// While a dialog is open with showModal(), the browser hides the rest of the page from screen
// readers. The toast can still be seen. The fix: a status of the dialog's own.
const dialogStatus = element('p', { className: 'error', role: 'status' });
if (fixed) code.after(dialogStatus);

byId('add-voucher').addEventListener('click', () => {
  toast.textContent = '';
  dialogStatus.textContent = '';
  code.value = '';
  dialog.showModal();
});
byId('cancel-voucher').addEventListener('click', () => dialog.close());
dialog.addEventListener('close', () => (toast.textContent = ''));

byId('voucher-form').addEventListener('submit', (event) => {
  event.preventDefault();
  if (code.value.trim().toUpperCase() === 'WELCOME') {
    dialog.close(); // the focus goes back to "Add voucher"
    setTimeout(showVoucherApplied, 500); // the shop's server takes a moment
  } else {
    (fixed ? dialogStatus : toast).textContent = 'This code has expired';
  }
});

// --- Bug 5: the status is added to the page together with its text ------------------------------

// Screen readers announce a change of a status they know. The fix: it is there, empty, from the start.
const voucherStatus = element('p', { className: 'success', role: 'status' });
if (fixed) byId('voucher').append(voucherStatus);

function showVoucherApplied() {
  voucherStatus.textContent = 'Voucher applied, you save 5 euros';
  if (!fixed) byId('voucher').append(voucherStatus);
}

// --- Bug 6: the email error is shown, and nothing else happens -----------------------------------

const email = byId('email');
const emailError = byId('email-error');

byId('form').addEventListener('submit', (event) => {
  event.preventDefault();
  const valid = /^\S+@\S+$/.test(email.value);
  email.classList.toggle('invalid', !valid);
  emailError.textContent = valid ? '' : 'Enter a valid address, such as name@example.com';
  if (fixed) {
    email.setAttribute('aria-invalid', String(!valid));
    email.setAttribute('aria-describedby', 'email-error');
    if (!valid) email.focus();
  }
  toast.textContent = valid ? 'Thank you for your order' : '';
});
