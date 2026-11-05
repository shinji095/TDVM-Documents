export function node<K extends keyof HTMLElementTagNameMap>(tag: K, text = ''): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  return element;
}

export function money(value: string | number) {
  return new Intl.NumberFormat('vi-VN').format(Number(value));
}

export function clear(element: HTMLElement) {
  element.replaceChildren();
}
