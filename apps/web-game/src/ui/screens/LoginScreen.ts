import { el, getUiRoot } from '../dom';
import { authApi } from '../../services/api/auth-api';
import { ApiRequestError } from '../../services/api/api-client';
import { setAuthenticated } from '../../stores/auth.store';
import { showToast } from '../components/Toast';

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
    const card = el('div', { className: 'auth-card' });

    const title = el('h1', { text: 'Project Civilization' });
    const subtitle = el('div', {
      className: 'subtitle',
      text: this.mode === 'login' ? 'Đăng nhập để tiếp tục' : 'Tạo tài khoản mới',
    });

    const errorBox = el('div', { className: 'form-error' });

    const form = el('form');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      void this.handleSubmit(errorBox);
    });

    if (this.mode === 'register') {
      form.appendChild(this.buildField('username', 'Tên người dùng', 'text'));
    }
    form.appendChild(this.buildField('email', 'Email', 'email'));
    form.appendChild(this.buildField('password', 'Mật khẩu', 'password'));

    const submitBtn = el('button', {
      className: 'btn',
      text: this.mode === 'login' ? 'Đăng nhập' : 'Đăng ký',
      attrs: { type: 'submit' },
    }) as HTMLButtonElement;
    form.appendChild(submitBtn);

    const switchLink = el('div', { className: 'switch-link' });
    switchLink.innerHTML =
      this.mode === 'login'
        ? 'Chưa có tài khoản? <a id="switch-mode">Đăng ký ngay</a>'
        : 'Đã có tài khoản? <a id="switch-mode">Đăng nhập</a>';

    card.appendChild(title);
    card.appendChild(subtitle);
    card.appendChild(errorBox);
    card.appendChild(form);
    card.appendChild(switchLink);
    this.root.appendChild(card);

    const switchEl = card.querySelector('#switch-mode');
    switchEl?.addEventListener('click', () => {
      this.mode = this.mode === 'login' ? 'register' : 'login';
      this.render();
    });
  }

  private buildField(name: string, labelText: string, type: string): HTMLElement {
    const field = el('div', { className: 'form-field' });
    const label = el('label', { text: labelText, attrs: { for: name } });
    const input = el('input', {
      attrs: { id: name, name, type, required: 'true', autocomplete: type === 'password' ? 'current-password' : 'on' },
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
    const password = String(formData.get('password') ?? '').trim();
    const username = String(formData.get('username') ?? '').trim();

    const submitBtn = form.querySelector('button[type="submit"]') as HTMLButtonElement;
    submitBtn.disabled = true;
    submitBtn.textContent = this.mode === 'login' ? 'Đang đăng nhập...' : 'Đang đăng ký...';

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

      showToast(this.mode === 'login' ? 'Đăng nhập thành công!' : 'Tạo tài khoản thành công!', 'success');
      this.options.onSuccess(Boolean(result.player.civilizationId));
    } catch (error) {
      if (error instanceof ApiRequestError) {
        errorBox.textContent = error.message;
      } else {
        errorBox.textContent = 'Không thể kết nối tới server';
      }
      errorBox.classList.add('visible');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = this.mode === 'login' ? 'Đăng nhập' : 'Đăng ký';
    }
  }
}
