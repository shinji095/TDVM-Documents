import { el, getUiRoot } from '../dom';
import { authApi } from '../../services/api/auth-api';
import { ApiRequestError } from '../../services/api/api-client';
import { setAuthenticated } from '../../stores/auth.store';
import { showToast } from '../components/Toast';
import { getLang, LANGUAGES, setLang, t } from '../../i18n';

export interface LoginScreenOptions {
  onSuccess: (hasCivilization: boolean) => void;
}

/**
 * Renders a login/register card over the Phaser canvas. Only one of
 * login/register form is visible at a time; switching is done in-place
 * without reloading the scene, per ARCHITECTURE.md "HTML/CSS handles forms".
 */
export class LoginScreen {
  private root: HTMLElement;
  private mode: 'login' | 'register' = 'login';
  private options: LoginScreenOptions;
  private email = '';
  private username = '';

  constructor(options: LoginScreenOptions) {
    this.options = options;
    this.root = el('div', { className: 'auth-screen' });
    getUiRoot().appendChild(this.root);
    this.render();
  }

  destroy() {
    this.root.remove();
  }

  private render() {
    this.root.innerHTML = '';
    const layout = el('div', { className: 'auth-layout' });
    const intro = el('div', { className: 'auth-intro' });
    intro.append(el('p', { className: 'auth-eyebrow', text: t('Bốn nền văn minh · Một thế giới') }), el('h1', { text: 'Project Civilization' }), el('p', { text: t('Dựng thành, dẫn quân và viết nên lịch sử của bạn.') }));
    const card = el('div', { className: 'auth-card' });

    const title = el('h2', { text: this.mode === 'login' ? t('Đăng nhập') : t('Tạo tài khoản mới') });
    const subtitle = el('div', {
      className: 'subtitle',
      text: this.mode === 'login' ? t('Đăng nhập để tiếp tục') : t('Tạo tài khoản mới'),
    });

    const errorBox = el('div', { className: 'form-error', attrs: { role: 'alert', 'aria-live': 'assertive' } });

    const form = el('form');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      void this.handleSubmit(errorBox);
    });

    if (this.mode === 'register') {
      form.appendChild(this.buildField('username', t('Tên người dùng'), 'text'));
    }
    form.appendChild(this.buildField('email', 'Email', 'email'));
    form.appendChild(this.buildField('password', t('Mật khẩu'), 'password'));

    const submitBtn = el('button', {
      className: 'btn',
      text: this.mode === 'login' ? t('Đăng nhập') : t('Đăng ký'),
      attrs: { type: 'submit' },
    }) as HTMLButtonElement;
    form.appendChild(submitBtn);

    const switchLink = el('div', { className: 'switch-link' });
    switchLink.appendChild(document.createTextNode(this.mode === 'login' ? t('Chưa có tài khoản? ') : t('Đã có tài khoản? ')));
    const switchEl = el('button', { className: 'text-button', text: this.mode === 'login' ? t('Đăng ký ngay') : t('Đăng nhập'), attrs: { type: 'button' } });
    switchLink.appendChild(switchEl);

    card.appendChild(title);
    card.appendChild(subtitle);
    card.appendChild(errorBox);
    card.appendChild(form);
    card.appendChild(switchLink);
    card.appendChild(this.buildLanguageSwitch());
    layout.append(intro, card);
    this.root.appendChild(layout);

    switchEl.addEventListener('click', () => {
      const values = new FormData(form);
      this.email = String(values.get('email') ?? '');
      this.username = String(values.get('username') ?? this.username);
      this.mode = this.mode === 'login' ? 'register' : 'login';
      this.render();
      this.root.querySelector<HTMLInputElement>('input')?.focus();
    });
  }

  /** Language choice, so a new player can switch before logging in. */
  private buildLanguageSwitch(): HTMLElement {
    const row = el('div', { className: 'switch-link language-switch' });
    for (const lang of LANGUAGES) {
      if (lang.code === getLang()) {
        row.appendChild(el('strong', { text: lang.label }));
      } else {
        const link = el('a', { text: lang.label, attrs: { href: '#', lang: lang.code } });
        link.addEventListener('click', (event) => {
          event.preventDefault();
          setLang(lang.code);
        });
        row.appendChild(link);
      }
    }
    return row;
  }

  private buildField(name: string, labelText: string, type: string): HTMLElement {
    const field = el('div', { className: 'form-field' });
    const label = el('label', { text: labelText, attrs: { for: name } });
    const input = el('input', {
      attrs: { id: name, name, type, required: 'true', value: name === 'email' ? this.email : name === 'username' ? this.username : '', autocomplete: type === 'password' ? this.mode === 'register' ? 'new-password' : 'current-password' : name === 'email' ? 'email' : 'username' },
    });
    field.appendChild(label);
    field.appendChild(input);
    return field;
  }

  private async handleSubmit(errorBox: HTMLElement) {
    errorBox.classList.remove('visible');
    const form = this.root.querySelector('form') as HTMLFormElement;
    const formData = new FormData(form);
    const email = String(formData.get('email') ?? '').trim();
    const password = String(formData.get('password') ?? '');
    const username = String(formData.get('username') ?? '').trim();

    const submitBtn = form.querySelector('button[type="submit"]') as HTMLButtonElement;
    submitBtn.disabled = true;
    submitBtn.textContent = this.mode === 'login' ? t('Đang đăng nhập...') : t('Đang đăng ký...');

    try {
      const result =
        this.mode === 'login' ? await authApi.login(email, password) : await authApi.register(email, username, password);

      setAuthenticated(
        result.user,
        result.player,
        result.tokens.accessToken,
        result.tokens.refreshToken,
        result.tokens.expiresIn,
      );

      showToast(this.mode === 'login' ? t('Đăng nhập thành công!') : t('Tạo tài khoản thành công!'), 'success');
      this.options.onSuccess(Boolean(result.player.civilizationId));
    } catch (error) {
      if (error instanceof ApiRequestError) {
        errorBox.textContent = error.message;
      } else {
        errorBox.textContent = t('Không thể kết nối tới server');
      }
      errorBox.classList.add('visible');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = this.mode === 'login' ? t('Đăng nhập') : t('Đăng ký');
    }
  }
}
