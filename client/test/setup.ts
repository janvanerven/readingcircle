import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';
import i18n from '../src/i18n';

// jsdom does not open or close dialogs
HTMLDialogElement.prototype.showModal ??= function () {
  this.open = true;
};
HTMLDialogElement.prototype.close ??= function () {
  this.open = false;
  this.dispatchEvent(new Event('close'));
};

afterEach(async () => {
  cleanup();
  localStorage.clear();
  await i18n.changeLanguage('en');
});
