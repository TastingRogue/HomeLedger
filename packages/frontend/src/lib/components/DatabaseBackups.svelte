<script lang="ts">
  import { onMount } from 'svelte';
  import { t } from '#lib/i18n/index.ts';
  import { formatDateTime, formatNumber } from '#lib/utils/format.ts';
  import { apiFetchBlob, apiGet, apiPut, apiPost, ApiError } from '#lib/api/client.ts';
  import { listSnapshots, createSnapshot, restoreSnapshot, uploadSnapshot, type SnapshotInfo } from '#lib/api/backup.ts';
  import { modalPanel, scrim } from '#lib/motion/index.ts';
  // ─── Admin: whole-DB snapshots (P1.8) ───
  let backupSchedule = $state({ enabled: true, frequency: 'daily', retention: 7, cron: '', timezone: '' });
  let backupBusy = $state(false);
  let uploadInput: HTMLInputElement;
  let uploading = $state(false);
  let uploadedPreview = $state<{ filename: string; users: number; accounts: number } | null>(null);
  async function handleUpload(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || uploading) return;
    snapsError = ''; snapsMsg = '';
    if (!file.name.toLowerCase().endsWith('.db.gz')) { snapsError = $t('backup.upload_invalid'); return; }
    if (file.size > 64 * 1024 * 1024) { snapsError = $t('backup.upload_large'); return; }
    uploading = true;
    try {
      const result = await uploadSnapshot(file);
      await loadSnapshots();
      openRestore(result.snapshot);
      uploadedPreview = { filename: file.name, users: result.users, accounts: result.accounts };
    } catch (error) { snapsError = error instanceof Error ? error.message : $t('common.error'); }
    finally { uploading = false; }
  }
  async function saveBackupSettings() {
    backupBusy = true; snapsError = ''; snapsMsg = '';
    try { backupSchedule = await apiPut<typeof backupSchedule>('/backup/schedule', backupSchedule); snapsMsg = $t('admin.saved'); }
    catch(e) { snapsError = e instanceof Error ? e.message : String(e); }
    finally { backupBusy = false; }
  }
  async function downloadSnapshot(name: string) {
    backupBusy = true; snapsError = '';
    try { const blob = await apiFetchBlob(`/backup/snapshots/${encodeURIComponent(name)}/download`); const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = name; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
    catch(e) { snapsError = e instanceof Error ? e.message : String(e); }
    finally { backupBusy = false; }
  }
  async function deleteSnapshots(names: string[]) {
    if (!window.confirm($t('backup.delete_confirm', { n: names.length }))) return;
    backupBusy = true; snapsError = '';
    try { await apiPost('/backup/snapshots/delete', { names, confirmed: true }); await loadSnapshots(); }
    catch(e) { snapsError = e instanceof Error ? e.message : String(e); }
    finally { backupBusy = false; }
  }
  let snapshots = $state<SnapshotInfo[]>([]);
  let snapsLoading = $state(false);
  let snapsError = $state('');
  let snapsMsg = $state('');
  let creatingSnap = $state(false);
  // restore modal
  let restoreTarget = $state<SnapshotInfo | null>(null);
  let restoreConfirmText = $state('');
  let restoring = $state(false);
  let restoreError = $state('');
  let restoreDone = $state('');

  async function loadSnapshots() {
    snapsLoading = true; snapsError = '';
    try {
      [snapshots, backupSchedule] = await Promise.all([listSnapshots(), apiGet<typeof backupSchedule>('/backup/schedule')]);
    } catch (e) {
      snapsError = e instanceof ApiError ? e.message : $t('common.error');
    } finally { snapsLoading = false; }
  }

  async function handleCreateSnapshot() {
    creatingSnap = true; snapsError = ''; snapsMsg = '';
    try {
      const res = await createSnapshot();
      snapsMsg = res.rotatedOut > 0
        ? $t('admin.snap_created_rotated', { n: res.rotatedOut })
        : $t('admin.snap_created');
      await loadSnapshots();
      setTimeout(() => { snapsMsg = ''; }, 4000);
    } catch (e) {
      snapsError = e instanceof ApiError ? e.message : $t('common.error');
    } finally { creatingSnap = false; }
  }

  function openRestore(s: SnapshotInfo) { uploadedPreview = null; restoreTarget = s; restoreConfirmText = ''; restoreError = ''; restoreDone = ''; }
  async function submitRestore() {
    if (!restoreTarget || restoring || restoreConfirmText !== 'RESTORE') return;
    restoring = true; restoreError = '';
    try {
      await restoreSnapshot(restoreTarget.name, true);
      restoreDone = $t('admin.restore_done');
    } catch (e) {
      restoreError = e instanceof ApiError ? e.message : $t('common.error');
    } finally { restoring = false; }
  }

  function fmtBytes(n: number): string {
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${formatNumber(n / 1024)} KB`;
    return `${formatNumber(n / (1024 * 1024))} MB`;
  }

  function closeRestore() { if (!restoring) restoreTarget = null; }
  onMount(loadSnapshots);
</script>
<svelte:window onkeydown={event => { if (event.key === 'Escape') closeRestore(); }} />
        <!-- ─── Admin: DB snapshots (P1.8) ─── -->
        <div class="card">
          <div class="snap-head">
            <h3 class="card-title" style="margin:0">{$t('admin.snapshots_title')}</h3>
            <button class="btn-save" onclick={handleCreateSnapshot} disabled={creatingSnap || backupBusy || snapsLoading || uploading}>
              {creatingSnap ? $t('common.saving') : $t('admin.create_snapshot')}
            </button>
          </div>
          <div class="upload-backup">
            <input class="upload-input" type="file" accept=".db.gz" bind:this={uploadInput} onchange={handleUpload} aria-label={$t('backup.upload_file')} />
            <button disabled={backupBusy || creatingSnap || snapsLoading || uploading} onclick={() => uploadInput.click()}>{uploading ? $t('backup.upload_validating') : $t('backup.upload_file')}</button>
            <p class="pref-desc">{$t('backup.upload_hint')}</p>
          </div>
          <p class="pref-desc snap-desc">{$t('backup.snapshot_scope')}</p>
          <div class="backup-schedule">
            <label class="backup-toggle"><input type="checkbox" bind:checked={backupSchedule.enabled} /> {$t('backup.automatic')}</label>
            <label>{$t('backup.frequency')}<select bind:value={backupSchedule.frequency}><option value="hourly">{$t('backup.hourly')}</option><option value="daily">{$t('subscriptions.daily')}</option><option value="weekly">{$t('subscriptions.weekly')}</option><option value="monthly">{$t('subscriptions.monthly')}</option>{#if backupSchedule.frequency === 'custom'}<option value="custom">{$t('backup.custom_schedule')}</option>{/if}</select></label>
            <label>{$t('backup.retention')}<input type="number" min="1" max="365" bind:value={backupSchedule.retention} /></label>
            <button class="btn-save" disabled={backupBusy || creatingSnap || snapsLoading || uploading} onclick={saveBackupSettings}>{$t('settings.save_changes')}</button>
          </div>
          <p class="pref-desc">{backupSchedule.frequency === 'custom' ? backupSchedule.cron : $t(`backup.schedule_${backupSchedule.frequency}`)} · {backupSchedule.timezone}</p>
          <details class="pref-desc"><summary>{$t('backup.advanced')}</summary><p>{$t('backup.remote_hint')}</p></details>
          {#if snapshots.length}<button class="btn-action-sm danger" disabled={backupBusy || creatingSnap || snapsLoading || uploading} onclick={() => deleteSnapshots(snapshots.map(s => s.name))}>{$t('backup.delete_all')}</button>{/if}
          {#if snapsMsg}<div class="card-msg">{snapsMsg}</div>{/if}
          {#if snapsError}<div class="form-alert" role="alert">{snapsError}</div>{/if}
          {#if snapsLoading}
            <div class="loading-state">{$t('common.loading')}</div>
          {:else if snapshots.length === 0}
            <div class="loading-state">{$t('admin.no_snapshots')}</div>
          {:else}
            <div class="admin-table">
              {#each snapshots as s (s.name)}
                <div class="admin-row">
                  <div class="admin-user">
                    <span class="admin-name snap-name">{s.name}</span>
                    <span class="admin-email">{formatDateTime(s.createdAt)} · {fmtBytes(s.size)}</span>
                  </div>
                  <div class="admin-actions">
                    <button class="btn-action-sm" disabled={backupBusy || creatingSnap || snapsLoading || uploading} onclick={() => downloadSnapshot(s.name)}>{$t('common.download')}</button>
                    <button class="btn-action-sm danger" disabled={backupBusy || creatingSnap || snapsLoading || uploading} onclick={() => deleteSnapshots([s.name])}>{$t('common.delete')}</button>
                    <button class="btn-action-sm danger" disabled={backupBusy || creatingSnap || snapsLoading || uploading} onclick={() => openRestore(s)}>{$t('admin.restore')}</button>
                  </div>
                </div>
              {/each}
            </div>
          {/if}
        </div>
<!-- Admin: restore DB snapshot (P1.8) — DESTRUCTIVE -->
{#if restoreTarget}
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <div class="modal-backdrop" onclick={closeRestore} role="presentation" transition:scrim>
    <div class="modal-content" onclick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" tabindex="-1" transition:modalPanel>
      <div class="modal-header">
        <h3 class="modal-title">{$t('admin.restore_title')}</h3>
        <button class="modal-close" onclick={closeRestore} aria-label={$t('common.close')}>&times;</button>
      </div>
      {#if restoreDone}
        <div class="modal-form">
          <div class="modal-success">{restoreDone}</div>
          <p class="pref-desc">{$t('admin.restore_reload_hint')}</p>
          <div class="modal-actions">
            <button type="button" class="btn-submit" onclick={() => window.location.reload()}>{$t('admin.reload')}</button>
          </div>
        </div>
      {:else}
        <div class="modal-form">
          <p class="confirm-text danger-text">{$t('admin.restore_warning')}</p>
          <p class="file-info">{uploadedPreview?.filename ?? restoreTarget.name}</p>
          {#if uploadedPreview}<p class="preview-summary">{$t('backup.upload_valid', { users: uploadedPreview.users, accounts: uploadedPreview.accounts })}</p><p class="pref-desc">{$t('backup.upload_saved')}</p>{/if}
          <div class="form-field">
            <label for="restore-confirm">{$t('admin.restore_type_confirm')}</label>
            <input id="restore-confirm" type="text" bind:value={restoreConfirmText} placeholder="RESTORE" autocomplete="off" />
          </div>
          {#if restoreError}<p class="modal-error">{restoreError}</p>{/if}
          <div class="modal-actions">
            <button type="button" class="btn-cancel" onclick={closeRestore}>{$t('common.cancel')}</button>
            <button type="button" class="btn-danger-solid" onclick={submitRestore} disabled={restoring || restoreConfirmText !== 'RESTORE'}>
              {restoring ? '...' : $t('admin.restore')}
            </button>
          </div>
        </div>
      {/if}
    </div>
  </div>
{/if}

<style>
  .upload-input { display: none; }
  .upload-backup { margin-top: 16px; }
  .preview-summary { color: var(--accent-green); }
  .card { background: var(--bg-card); border: 1px solid var(--border-default); border-radius: var(--radius-lg); padding: 20px; }
  .snap-head, .admin-row { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
  .card-title { font-size: 16px; color: var(--text-primary); }
  .pref-desc { font-size: 13px; color: var(--text-secondary); line-height: 1.6; }
  .snap-desc { margin: 14px 0; max-width: 80ch; }
  .backup-schedule { display: flex; flex-wrap: wrap; align-items: end; gap: 16px; padding: 16px 0; margin: 16px 0; border-block: 1px solid var(--border-subtle); }
  .backup-schedule label { display: grid; gap: 8px; font-size: 13px; }
  .backup-schedule .backup-toggle { display: flex; align-items: center; align-self: center; }
  .backup-toggle input { width: 16px; height: 16px; flex: 0 0 16px; margin: 0; }
  .backup-schedule input[type="number"] { width: 100px; }
  select, input { background: var(--bg-input); color: var(--text-primary); border: 1px solid var(--border-default); border-radius: var(--radius-sm); padding: 9px 12px; }
  button { padding: 9px 14px; border: 1px solid var(--border-default); border-radius: var(--radius-sm); background: var(--bg-elevated); color: var(--text-primary); cursor: pointer; font-size: 13px; }
  button:disabled { opacity: .5; cursor: not-allowed; }
  .btn-save, .btn-submit { background: var(--accent-purple); color: white; border-color: transparent; }
  .danger, .danger-text, .modal-error, .form-alert { color: var(--accent-red); }
  .btn-danger-solid { color: white; background: var(--accent-red); }
  .card-msg, .modal-success { color: var(--accent-green); }
  .card-msg, .form-alert { padding: 12px 0; }
  .admin-row { padding: 16px 0; border-bottom: 1px solid var(--border-subtle); }
  .admin-user { display: grid; gap: 6px; min-width: 0; }
  .snap-name { font: 12px var(--font-mono); overflow-wrap: anywhere; }
  .admin-email { color: var(--text-secondary); font-size: 12px; }
  .admin-actions { display: flex; gap: 8px; flex-wrap: wrap; }
  .loading-state { padding: 24px 0; color: var(--text-secondary); }
  .modal-backdrop { position: fixed; inset: 0; z-index: 1000; display: flex; align-items: center; justify-content: center; padding: 16px; background: rgb(0 0 0 / .65); }
  .modal-content { width: min(100%, 520px); max-height: 90dvh; overflow-y: auto; overscroll-behavior: contain; background: var(--bg-card); border: 1px solid var(--border-default); border-radius: var(--radius-lg); }
  .modal-header { display: flex; align-items: center; justify-content: space-between; padding: 16px 20px; border-bottom: 1px solid var(--border-default); }
  .modal-title { margin: 0; font-size: 16px; }
  .modal-form { padding: 20px; display: grid; gap: 16px; }
  .modal-actions { display: flex; justify-content: flex-end; gap: 10px; }
  .form-field { display: grid; gap: 8px; }
  .file-info { overflow-wrap: anywhere; font-size: 12px; }
  .confirm-text { line-height: 1.6; }
  @media (max-width: 600px) { .card { padding: 16px; } .backup-schedule { align-items: stretch; } .backup-schedule label { flex: 1 1 130px; } }
</style>
