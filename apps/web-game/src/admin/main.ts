import { apiClient, ApiRequestError } from '../services/api/api-client';
import { tokenStorage } from '../services/token-storage';
import { adminApi } from '../services/api/admin-api';
import type { AdminPlayerDetail, AdminPlayerRow, AdminSummary } from '../types/api.types';
import { UNIT_LABELS } from '../types/game.types';
import { clear, node } from './dom';

const root = document.querySelector<HTMLDivElement>('#admin-root')!;
let selectedPlayer: AdminPlayerDetail | null = null;
let players: AdminPlayerRow[] = [];

function toast(message: string, error = false) {
  document.querySelector('.toast')?.remove();
  const item = node('div', message);
  item.className = `toast${error ? ' error' : ''}`;
  document.body.appendChild(item);
  window.setTimeout(() => item.remove(), 3000);
}

function errorMessage(error: unknown) {
  return error instanceof ApiRequestError ? error.message : 'Không thể kết nối máy chủ';
}

function authHeaders() {
  return Boolean(tokenStorage.isAuthenticated());
}

function renderLogin() {
  root.innerHTML = '';
  const wrap = node('div');
  wrap.className = 'admin-login';
  wrap.innerHTML = `<div class="admin-login-card"><div class="brand-kicker">PROJECT CIVILIZATION</div><h1>Admin Console</h1><p>Đăng nhập bằng tài khoản có role ADMIN.</p><form><input name="email" type="email" placeholder="Email" required><input name="password" type="password" placeholder="Mật khẩu" required><button type="submit" class="btn primary">Đăng nhập</button><div class="login-error"></div></form></div>`;
  const style = document.createElement('style');
  style.textContent = `.admin-login{min-height:100vh;display:grid;place-items:center;background:radial-gradient(circle at 50% 0,#1d3557,#0c111b)}.admin-login-card{width:380px;padding:32px;border:1px solid #2a3c55;border-radius:15px;background:#131c29;box-shadow:0 20px 70px #0008}.admin-login-card h1{margin:8px 0}.admin-login-card p{color:#8796ac;font-size:13px;margin-bottom:22px}.admin-login-card form{display:grid;gap:11px}.login-error{color:#ff9298;font-size:12px;min-height:17px}`;
  document.head.appendChild(style);
  root.appendChild(wrap);
  wrap.querySelector('form')!.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    const data = new FormData(form);
    try {
      const response = await apiClient.post<{ data: { tokens: { accessToken: string; refreshToken: string; expiresIn: number }; user: any; player: any } }>('/auth/login', {
        email: data.get('email'), password: data.get('password'),
      });
      const payload = response.data.data;
      tokenStorage.setTokens(payload.tokens.accessToken, payload.tokens.refreshToken, payload.tokens.expiresIn);
      await boot();
    } catch (error) {
      form.querySelector('.login-error')!.textContent = errorMessage(error);
    }
  });
}

function renderShell(summary: AdminSummary) {
  root.innerHTML = '';
  const shell = node('div');
  shell.className = 'admin-shell';
  shell.innerHTML = `<aside class="sidebar"><div class="brand"><div class="brand-kicker">PROJECT CIVILIZATION</div><h1>Admin Console</h1></div><nav class="nav"><button data-view="dashboard" class="active">Overview</button><button data-view="players">Players</button><button data-view="config">Game Config</button></nav><div class="sidebar-footer">Server-authoritative QA tools<br>Local development only</div></aside><main class="main"><div class="topbar"><div><h2 id="page-title">Overview</h2><p id="page-subtitle">Theo dõi trạng thái game và môi trường test</p></div><div class="user-pill"><span class="avatar">A</span> Administrator</div></div><div id="view"></div></main>`;
  root.appendChild(shell);
  shell.querySelectorAll<HTMLButtonElement>('.nav button').forEach((button) => button.addEventListener('click', () => {
    shell.querySelectorAll('.nav button').forEach((b) => b.classList.remove('active'));
    button.classList.add('active');
    const view = button.dataset.view!;
    if (view === 'players') renderPlayersView(shell.querySelector('#view')!);
    else if (view === 'config') renderConfigView(shell.querySelector('#view')!);
    else renderDashboard(shell.querySelector('#view')!, summary);
  }));
  renderDashboard(shell.querySelector('#view')!, summary);
}

function renderDashboard(view: HTMLElement, summary: AdminSummary) {
  clear(view);
  const stats = node('div'); stats.className = 'stats';
  const items = [['Users', summary.totalUsers], ['Players', summary.totalPlayers], ['Cities', summary.totalCities], ['Battles', summary.totalBattles], ['Config', `v${summary.activeConfigVersion ?? '-'}`]];
  items.forEach(([label, value]) => { const card = node('div'); card.className = 'stat'; card.innerHTML = `<div class="stat-label">${label}</div><div class="stat-value">${value}</div>`; stats.appendChild(card); });
  const panel = node('div'); panel.className = 'panel'; panel.innerHTML = '<h3>Test controls</h3><p class="panel-subtitle">Dùng Players để chỉnh tài nguyên, army, level hoặc force-complete queue. Dùng Game Config để bật/tắt fast-test preset.</p><button class="btn primary" id="go-players">Quản lý người chơi</button> <button class="btn" id="go-config">Quản lý config</button>';
  view.append(stats, panel);
  panel.querySelector('#go-players')!.addEventListener('click', () => document.querySelector<HTMLButtonElement>('[data-view="players"]')!.click());
  panel.querySelector('#go-config')!.addEventListener('click', () => document.querySelector<HTMLButtonElement>('[data-view="config"]')!.click());
}

async function renderPlayersView(view: HTMLElement) {
  clear(view);
  const workspace = node('div'); workspace.className = 'workspace';
  const listPanel = node('section'); listPanel.className = 'panel'; listPanel.innerHTML = '<h3>Players</h3><p class="panel-subtitle">Tìm account theo username hoặc email.</p><div class="toolbar"><input id="player-search" placeholder="Search player..."><button class="btn primary" id="search-btn">Search</button></div><div class="player-list" id="player-list"></div>';
  const detailPanel = node('section'); detailPanel.className = 'panel detail'; detailPanel.innerHTML = '<div class="empty">Chọn một player để xem và chỉnh dữ liệu.</div>';
  workspace.append(listPanel, detailPanel); view.appendChild(workspace);
  const load = async () => { try { const result = await adminApi.players((listPanel.querySelector('#player-search') as HTMLInputElement).value); players = result.players; const list = listPanel.querySelector('#player-list')!; list.innerHTML = ''; players.forEach((p) => { const row = node('button'); row.className = 'player-row'; row.innerHTML = `<div><div class="player-name">${p.username}<span class="role">${p.user.role}</span></div><div class="player-meta">${p.user.email} · Lv.${p.level} · ${p.civilization?.name ?? 'Chưa chọn civilization'}</div></div><div>${p.hasCity ? 'CITY' : '—'}</div>`; row.addEventListener('click', () => void loadDetail(p.id, detailPanel)); list.appendChild(row); }); } catch (error) { toast(errorMessage(error), true); } };
  listPanel.querySelector('#search-btn')!.addEventListener('click', () => void load());
  listPanel.querySelector('#player-search')!.addEventListener('keydown', (e) => { if ((e as KeyboardEvent).key === 'Enter') void load(); });
  await load();
}

async function loadDetail(id: string, panel: HTMLElement) {
  try { selectedPlayer = await adminApi.player(id); renderDetail(panel, selectedPlayer); } catch (error) { toast(errorMessage(error), true); }
}

function renderDetail(panel: HTMLElement, player: AdminPlayerDetail) {
  panel.innerHTML = `<h3>${player.username}</h3><p class="panel-subtitle">${player.user.email} · ${player.civilization?.name ?? 'No civilization'}</p><div class="detail-section"><strong>Progress</strong><div class="detail-grid"><div class="field"><label>LEVEL</label><input id="level" type="number" min="1" value="${player.level}"></div><div class="field"><label>EXP</label><input id="exp" type="number" min="0" value="${player.exp}"></div></div><div class="form-actions"><button class="btn primary" id="save-progress">Save progress</button></div></div><div class="detail-section"><strong>Resources</strong><div class="detail-grid">${['WOOD','STONE','FOOD','GOLD'].map((code) => `<div class="field"><label>${code}</label><input id="res-${code}" type="number" min="0" value="${player.city?.resources.find((r) => r.resourceCode === code)?.amount ?? 0}"></div>`).join('')}</div><div class="form-actions"><button class="btn primary" id="set-resources">Set exact amounts</button><button class="btn" id="grant-resources">Grant + amounts</button></div></div><div class="detail-section"><strong>Army</strong><div class="detail-grid"><div class="field"><label>UNIT</label><select id="unit">${Object.keys(UNIT_LABELS).map((code) => `<option>${code}</option>`).join('')}</select></div><div class="field"><label>QUANTITY</label><input id="quantity" type="number" min="0" value="0"></div></div><div class="form-actions"><button class="btn primary" id="set-army">Set army unit</button></div><div class="chips">${(player.city?.armyUnits ?? []).map((u) => `<span class="chip">${u.unitCode}: ${u.quantity}</span>`).join('')}</div></div><div class="detail-section"><strong>Queues</strong>${player.city?.activeConstructionQueue ? `<div class="queue">Construction: ${player.city.activeConstructionQueue.buildingCode} → Lv.${player.city.activeConstructionQueue.targetLevel}<br><button class="btn" id="force-build">Force complete</button></div>` : '<div class="chip">No construction queue</div>'}${player.city?.activeTrainingQueue ? `<div class="queue">Training: ${player.city.activeTrainingQueue.unitCode} × ${player.city.activeTrainingQueue.quantity}<br><button class="btn" id="force-train">Force complete</button></div>` : '<div class="chip">No training queue</div>'}</div>`;
  const values = () => Object.fromEntries(['WOOD','STONE','FOOD','GOLD'].map((code) => [code, Number((panel.querySelector(`#res-${code}`) as HTMLInputElement).value)]));
  panel.querySelector('#save-progress')!.addEventListener('click', async () => { await runAction(() => adminApi.setProgress(player.id, { level: Number((panel.querySelector('#level') as HTMLInputElement).value), exp: Number((panel.querySelector('#exp') as HTMLInputElement).value) }), panel); });
  panel.querySelector('#set-resources')!.addEventListener('click', async () => { await runAction(() => adminApi.setResources(player.id, values()), panel); });
  panel.querySelector('#grant-resources')!.addEventListener('click', async () => { await runAction(() => adminApi.grantResources(player.id, values()), panel); });
  panel.querySelector('#set-army')!.addEventListener('click', async () => { await runAction(() => adminApi.setArmy(player.id, (panel.querySelector('#unit') as HTMLSelectElement).value, Number((panel.querySelector('#quantity') as HTMLInputElement).value)), panel); });
  panel.querySelector('#force-build')?.addEventListener('click', async () => { await runAction(() => adminApi.forceConstruction(player.id), panel); });
  panel.querySelector('#force-train')?.addEventListener('click', async () => { await runAction(() => adminApi.forceTraining(player.id), panel); });
}

async function runAction(action: () => Promise<AdminPlayerDetail>, panel: HTMLElement) { try { selectedPlayer = await action(); renderDetail(panel, selectedPlayer); toast('Đã cập nhật thành công'); } catch (error) { toast(errorMessage(error), true); } }

async function renderConfigView(view: HTMLElement) {
  clear(view); const panel = node('section'); panel.className = 'panel'; panel.innerHTML = '<h3>Game Config Versions</h3><p class="panel-subtitle">Bật version 1 để về balance gốc, hoặc version 2 để dùng fast-test.</p><div class="config-list" id="config-list"></div>'; view.appendChild(panel);
  try { const result = await adminApi.configs(); const list = panel.querySelector('#config-list')!; result.versions.forEach((config) => { const row = node('div'); row.className = `config-row${config.status === 'ACTIVE' ? ' active' : ''}`; row.innerHTML = `<div><strong>Version ${config.version}</strong><div class="panel-subtitle">${config.checksum} · ${new Date(config.createdAt).toLocaleString('vi-VN')}</div></div><div>${config.status === 'ACTIVE' ? '<span class="config-status">ACTIVE</span>' : '<button class="btn">Activate</button>'}</div>`; row.querySelector('button')?.addEventListener('click', async () => { try { await adminApi.activateConfig(config.version); toast(`Đã activate config v${config.version}`); await renderConfigView(view); } catch (error) { toast(errorMessage(error), true); } }); list.appendChild(row); }); } catch (error) { toast(errorMessage(error), true); }
}

async function boot() {
  if (!authHeaders()) return renderLogin();
  try { const summary = await adminApi.summary(); renderShell(summary); } catch { tokenStorage.clear(); renderLogin(); }
}

void boot();
