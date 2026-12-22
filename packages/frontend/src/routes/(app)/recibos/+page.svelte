<script lang="ts">
  import Icon from '#lib/components/Icon.svelte';
  import { exposeViewActions } from '#lib/themes/view-actions.ts';
  import { onMount } from 'svelte';
  import { apiGet, apiPost } from '#lib/api/client.ts';
  import { analyzeAttachment, listReceipts, updateReceipt, setReceiptItemCategory, createTransactionFromReceipt, type ReceiptAnalysis } from '#lib/api/receipts.ts';
  import { listAttachments, uploadAttachment, previewAttachmentUrl, downloadAttachment as apiDownload, deleteAttachment, type Attachment } from '#lib/api/attachments.ts';
  import { formatCurrency, formatDateShort, nowDatetimeLocal } from '#lib/utils/format.ts';
  import DatePicker from '#lib/components/DatePicker.svelte';
  import { t } from '#lib/i18n/index.ts';
  import { modalPanel, scrim } from '#lib/motion/index.ts';
  import { createBatch, runBatch, countDone, isBusy, UPLOAD_ACCEPT, type BatchItem } from '#lib/utils/batch-upload.ts';

  interface Account { id:number; name:string }
  interface Category { id:number; name:string }
  interface TxLite { id:number; name:string; amount:number; date:string }

  let receipts = $state<ReceiptAnalysis[]>([]); let attachments = $state<Attachment[]>([]); let loading=$state(true); let analyzing=$state<number|null>(null); let error=$state(''); let selected=$state<ReceiptAnalysis|null>(null); let search=$state(''); let previewUrl=$state(''); let previewError=$state(false);
  let uploading=$state(false); let deleting=$state(false);
  // Upload modal state
  let showUpload=$state(false); let uploadFile=$state<File|null>(null); let uploadMode=$state<'existing'|'new'>('existing'); let uploadError=$state('');
  let accounts=$state<Account[]>([]); let categories=$state<Category[]>([]); let txs=$state<TxLite[]>([]);
  let linkTxId=$state(''); // existing tx
  let newTx=$state<{name:string;amount:string;accountId:string;categoryId:string;type:'Gasto'|'Ingreso';date:string}>({name:'',amount:'',accountId:'',categoryId:'',type:'Gasto',date:''});
  // Manual edit state for correcting/completing OCR output.
  let editing=$state(false); let saving=$state(false);
  let form=$state<{merchant:string;receiptDate:string;subtotal:string;tax:string;total:string;issuerRfc:string;uuid:string}>({merchant:'',receiptDate:'',subtotal:'',tax:'',total:'',issuerRfc:'',uuid:''});
  function startEdit(){ if(!selected)return; form={ merchant:selected.merchant??'', receiptDate:selected.receiptDate?selected.receiptDate.slice(0,10):'', subtotal:selected.subtotal!=null?String(selected.subtotal):'', tax:selected.tax!=null?String(selected.tax):'', total:selected.total!=null?String(selected.total):'', issuerRfc:selected.rfc??'', uuid:selected.uuid??'' }; editing=true; }
  function cancelEdit(){ editing=false; }

  // P4.6: create-transaction-from-receipt state.
  let showCreateTx=$state(false); let creatingTx=$state(false);
  let ctxAccountId=$state(''); let ctxCategoryId=$state('');
  function openCreateTx(){ if(!selected)return; ctxAccountId=accounts[0]?String(accounts[0].id):''; ctxCategoryId=categories[0]?String(categories[0].id):''; showCreateTx=true; }
  function closeCreateTx(){ showCreateTx=false; }
  async function submitCreateTx(){
    if(!selected)return;
    if(!ctxAccountId||!ctxCategoryId){ error=$t('receipts.ctx_need_fields'); return; }
    creatingTx=true; error='';
    try{
      const updated=await createTransactionFromReceipt(selected.id,{ accountId:Number(ctxAccountId), categoryId:Number(ctxCategoryId) });
      receipts=receipts.map(x=>x.id===updated.id?updated:x); selected=updated; showCreateTx=false;
    }catch(e){ error=e instanceof Error?e.message:$t('receipts.error_create_tx'); }
    finally{ creatingTx=false; }
  }
  // Assign a category to a receipt line item (item-level categorization).
  async function setItemCat(itemId:number, categoryId:string){
    if(!selected)return;
    try{
      const updated=await setReceiptItemCategory(selected.id, itemId, categoryId===''?null:Number(categoryId));
      receipts=receipts.map(x=>x.id===updated.id?updated:x); selected=updated;
    }catch(e){ error=e instanceof Error?e.message:$t('receipts.error_save'); }
  }
  async function saveEdit(){
    if(!selected)return; saving=true; error='';
    try{
      const updated=await updateReceipt(selected.id,{ merchant:form.merchant||null, receiptDate:form.receiptDate||null, subtotal:form.subtotal===''?null:Number(form.subtotal), tax:form.tax===''?null:Number(form.tax), total:form.total===''?null:Number(form.total), issuerRfc:form.issuerRfc||null, uuid:form.uuid||null });
      receipts=receipts.map(x=>x.id===updated.id?updated:x); selected=updated; editing=false;
    }catch(e){ error=e instanceof Error?e.message:$t('receipts.error_save'); }finally{ saving=false; }
  }
  const filtered = $derived(attachments.filter(a => { const r=receipts.find(x=>x.attachmentId===a.id); const q=search.trim().toLowerCase(); return !q || !!r && [r.merchant,r.rfc,r.filename,r.transactionName,r.uuid].some(v=>v?.toLowerCase().includes(q)); }));
  // True when the analyzed total and the linked transaction amount differ beyond a 1-cent rounding tolerance.
  const mismatch = $derived(!!selected && selected.total !== null && selected.transactionAmount !== null && Math.abs(Math.abs(selected.total) - Math.abs(selected.transactionAmount)) > 0.01);
  onMount(load);
  async function load(){ loading=true; error=''; try { const [r,a]=await Promise.all([listReceipts(),listAttachments()]); receipts=r; attachments=a; } catch(e){ error=e instanceof Error?e.message:$t('receipts.error_loading'); } finally{loading=false;}
    // Load accounts/categories for the detail panel's "create transaction" flow + item categorization.
    try{ const [accs,cats]=await Promise.all([apiGet<Account[]>('/accounts'),apiGet<Category[]>('/categories')]); accounts=accs; categories=cats; }catch{ /* pickers optional */ }
  }
  async function analyze(id:number){ analyzing=id; error=''; try{ const r=await analyzeAttachment(id); receipts=[r,...receipts.filter(x=>x.id!==r.id)]; selected=r; await preview(r); }catch(e){error=e instanceof Error?e.message:$t('receipts.error_analyze');}finally{analyzing=null;} }
  function revokePreview(){ if(previewUrl)URL.revokeObjectURL(previewUrl); previewUrl=''; }
  async function preview(r:ReceiptAnalysis){ revokePreview(); previewError=false; try{ previewUrl=await previewAttachmentUrl(r.attachmentId); }catch{ previewError=true; } }
  async function open(r:ReceiptAnalysis){selected=r;editing=false;await preview(r);} function close(){selected=null;editing=false;revokePreview();}
  async function openUpload(){
    uploadError=''; uploadFile=null; uploadMode='existing'; linkTxId='';
    newTx={name:'',amount:'',accountId:'',categoryId:'',type:'Gasto',date:nowDatetimeLocal()};
    showUpload=true;
    // Load accounts/categories/transactions lazily for the picker.
    try{
      const [accs,cats,txPage]=await Promise.all([
        apiGet<Account[]>('/accounts'),
        apiGet<Category[]>('/categories'),
        apiGet<{items:TxLite[]}>('/transactions',{ page:1, pageSize:100 }),
      ]);
      accounts=accs; categories=cats; txs=txPage.items??[];
      if(accs[0]) newTx.accountId=String(accs[0].id);
      if(cats[0]) newTx.categoryId=String(cats[0].id);
      if(txs.length===0) uploadMode='new';
    }catch{ /* pickers stay empty; user can still create a new tx if data loaded */ }
  }
  function closeUpload(){ showUpload=false; uploadFile=null; uploadError=''; }
  function handleKeydown(e:KeyboardEvent){ if(e.key!=='Escape')return; if(showUpload)closeUpload(); else if(selected)close(); }
  function onUploadFile(e:Event){ const input=e.target as HTMLInputElement; uploadFile=input.files?.[0]??null; }

  // ── Drag & drop / multi-file upload (issue #17) ──
  // Dropping files on the page (or using "Upload several") uploads each one and
  // analyzes it, with a per-file status list. Files that fail never stop the rest.
  let dragging=$state(false); let dragDepth=0;
  let batch=$state<BatchItem[]>([]);
  const batchBusy=$derived(isBusy(batch)); const batchDone=$derived(countDone(batch));
  const dragHasFiles=(e:DragEvent)=>Array.from(e.dataTransfer?.types??[]).includes('Files');
  function onDragEnter(e:DragEvent){ if(!dragHasFiles(e))return; e.preventDefault(); dragDepth++; dragging=true; }
  function onDragOver(e:DragEvent){ if(!dragHasFiles(e))return; e.preventDefault(); if(e.dataTransfer)e.dataTransfer.dropEffect='copy'; }
  function onDragLeave(e:DragEvent){ if(!dragHasFiles(e))return; dragDepth=Math.max(0,dragDepth-1); if(dragDepth===0)dragging=false; }
  function onDrop(e:DragEvent){
    if(!dragHasFiles(e))return;
    e.preventDefault(); // otherwise the browser navigates away to open the dropped file
    dragDepth=0; dragging=false;
    const files=Array.from(e.dataTransfer?.files??[]);
    if(files.length===0||selected||showCreateTx)return;
    if(showUpload){ uploadFile=files[0]??null; return; } // the open dialog takes one file to link to a transaction
    void startBatch(files);
  }
  function onPickMany(e:Event){ const input=e.target as HTMLInputElement; const files=Array.from(input.files??[]); input.value=''; if(files.length)void startBatch(files); }
  async function startBatch(files:File[]){
    if(batchBusy)return;
    batch=createBatch(files); error='';
    await runBatch(batch,{ upload:(f)=>uploadAttachment(f), analyze:(id)=>analyzeAttachment(id) });
    await load();
  }
  const batchLabel=(it:BatchItem)=>it.status==='rejected'
    ? $t('receipts.batch_reject_'+(it.reason??'type'))
    : $t('receipts.batch_status_'+it.status);
  async function submitUpload(){
    uploadError='';
    if(!uploadFile){ uploadError=$t('receipts.upload_need_file'); return; }
    let transactionId:number|undefined;
    if(uploadMode==='existing'){
      if(!linkTxId){ uploadError=$t('receipts.upload_need_tx'); return; }
      transactionId=Number(linkTxId);
    }
    uploading=true;
    try{
      if(uploadMode==='new'){
        const name=newTx.name.trim(); const amount=parseFloat(newTx.amount);
        if(!name || !newTx.accountId || !newTx.categoryId || isNaN(amount) || amount<=0){ uploadError=$t('receipts.upload_need_fields'); uploading=false; return; }
        const created=await apiPost<{id:number}>('/transactions',{
          name, accountId:Number(newTx.accountId), categoryId:Number(newTx.categoryId),
          amount:parseFloat(amount.toFixed(2)), type:newTx.type, date:new Date(newTx.date).toISOString(),
        });
        transactionId=created.id;
      }
      await uploadAttachment(uploadFile, transactionId?{transactionId}:undefined);
      closeUpload(); await load();
    }catch(err){ uploadError=err instanceof Error?err.message:$t('receipts.error_upload'); }
    finally{ uploading=false; }
  }
  async function download(){ if(!selected)return; error=''; try{ await apiDownload(selected.attachmentId, selected.filename??`comprobante-${selected.attachmentId}`); }catch(err){ error=err instanceof Error?err.message:$t('receipts.error_download'); } }
  async function remove(){
    if(!selected)return; if(!confirm($t('receipts.delete_confirm')))return;
    deleting=true; error='';
    try{ await deleteAttachment(selected.attachmentId); close(); await load(); }
    catch(err){ error=err instanceof Error?err.message:$t('receipts.error_delete'); }
    finally{ deleting=false; }
  }
  const status=(s:string)=>s==='completed'?$t('receipts.status_completed'):s==='failed'?$t('receipts.status_failed'):s==='processing'?$t('receipts.status_processing'):$t('receipts.status_pending'); const source=(s:string)=>s==='cfdi_xml'?$t('receipts.source_cfdi'):s==='ocr'?$t('receipts.source_ocr'):s==='pdf_text'?$t('receipts.source_pdf'):s==='pdf_ocr'?$t('receipts.source_pdf_ocr'):$t('receipts.source_unknown');

  exposeViewActions({'view.refresh':()=>load(),'receipts.create':()=>{void openUpload();}, 'receipts.edit':async r=>{let row=receipts.find(x=>x.id===r?.id);if(!row){await load();row=receipts.find(x=>x.id===r?.id);}if(!row)throw new Error('Unable to load this record. Refresh and try again.');void open(row);}});
</script>
<svelte:head><title>{$t('page_title.receipts')} · HomeLedger</title></svelte:head>
<svelte:window onkeydown={handleKeydown} ondragenter={onDragEnter} ondragover={onDragOver} ondragleave={onDragLeave} ondrop={onDrop} />
{#if dragging}<div class="drop-overlay" aria-hidden="true"><div class="drop-card"><span class="drop-icon">⬆</span><strong>{$t('receipts.drop_title')}</strong><span>{$t('receipts.drop_hint')}</span></div></div>{/if}
<div class="page"><header class="header"><div><p class="eyebrow">{$t('receipts.page_eyebrow')}</p><h1>{$t('receipts.page_title')}</h1><p class="subtitle">{$t('receipts.page_subtitle')}</p></div><div class="stats"><span>{$t('receipts.stat_analyzed',{n:receipts.length})}</span><span>{$t('receipts.stat_attachments',{n:attachments.length})}</span></div></header>
<div class="toolbar"><input bind:value={search} placeholder={$t('receipts.search_placeholder')}/><button class="secondary" onclick={load} disabled={loading}>{$t('receipts.refresh')}</button><button class="upload-btn" onclick={openUpload} disabled={uploading}>{uploading?$t('receipts.uploading'):$t('receipts.upload')}</button><label class="multi-btn" class:disabled={batchBusy}>{$t('receipts.upload_multiple')}<input type="file" multiple accept={UPLOAD_ACCEPT} onchange={onPickMany} disabled={batchBusy} hidden /></label></div>
{#if batch.length}<section class="batch-panel" role="status" aria-live="polite"><div class="batch-head"><strong>{$t('receipts.batch_title')}</strong><span>{$t('receipts.batch_summary',{ok:batchDone,total:batch.length})}</span>{#if !batchBusy}<button class="secondary" onclick={()=>batch=[]}>{$t('common.close')}</button>{/if}</div><ul>{#each batch as it (it.id)}<li class={'b-'+it.status}><span class="b-name" title={it.name}>{it.name}</span><span class="b-state" title={it.error??''}>{batchLabel(it)}</span></li>{/each}</ul></section>{/if}
{#if error}<div class="error">{error}</div>{/if}
<section class="table-card">{#if loading}<div class="empty">{$t('receipts.loading')}</div>{:else if attachments.length===0}<div class="empty"><strong>{$t('receipts.empty_title')}</strong><span>{$t('receipts.empty_desc')}</span></div>{:else}<div class="table-wrap"><table class="responsive-cards"><thead><tr><th>{$t('receipts.col_date')}</th><th>{$t('receipts.col_merchant')}</th><th>{$t('receipts.col_file')}</th><th>{$t('receipts.col_total')}</th><th>{$t('receipts.col_transaction')}</th><th>{$t('receipts.col_source')}</th><th>{$t('receipts.col_status')}</th><th></th></tr></thead><tbody>{#each filtered as a (a.id)}{@const r=receipts.find(x=>x.attachmentId===a.id)}<tr class:clickable={!!r} onclick={()=>r&&open(r)}><td class="merchant card-title-cell">{r?.merchant??$t('receipts.not_analyzed')}</td><td data-label={$t('receipts.col_date')}>{r?.receiptDate?formatDateShort(r.receiptDate):formatDateShort(a.createdAt)}</td><td class="filename" data-label={$t('receipts.col_file')}>{a.originalName??$t('receipts.col_file')}</td><td class="amount" data-label={$t('receipts.col_total')}>{r?.total!==null&&r?.total!==undefined?formatCurrency(r.total):'—'}</td><td data-label={$t('receipts.col_transaction')}>{r?.transactionName??(a.transactionId?`#${a.transactionId}`:'—')}</td><td data-label={$t('receipts.col_source')}>{r?source(r.sourceType):'—'}</td><td data-label={$t('receipts.col_status')}>{#if r}<span class="status" class:ok={r.status==='completed'} class:bad={r.status==='failed'}>{status(r.status)}</span>{:else}<span class="status">{$t('receipts.status_pending')}</span>{/if}</td><td>{#if !r||r.status==='failed'}<button class="analyze" onclick={(e)=>{e.stopPropagation();analyze(a.id)}} disabled={analyzing===a.id}>{analyzing===a.id?$t('receipts.analyzing'):$t('receipts.analyze')}</button>{:else}<button class="view" onclick={(e)=>{e.stopPropagation();open(r)}}>{$t('receipts.view')}</button>{/if}</td></tr>{/each}</tbody></table></div>{/if}</section></div>
{#if showUpload}
<div class="overlay" role="presentation" onclick={closeUpload} transition:scrim>
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="modal modal-sm" role="dialog" aria-modal="true" tabindex="-1" onclick={(e)=>e.stopPropagation()} transition:modalPanel>
    <div class="detail-head">
      <div><p class="eyebrow">{$t('receipts.page_eyebrow')}</p><h2>{$t('receipts.upload_title')}</h2></div>
      <button class="close" onclick={closeUpload}>×</button>
    </div>
    {#if uploadError}<div class="error">{uploadError}</div>{/if}
    <div class="upload-form">
      <label class="fld">{$t('receipts.upload_file')}
        <input type="file" accept="image/jpeg,image/png,image/webp,image/gif,application/pdf,.xml" onchange={onUploadFile} />
      </label>

      <!-- Camera capture (P4.14): on mobile this opens the rear camera directly.
           The captured photo flows through the same upload + OCR pipeline. -->
      <div class="camera-row">
        <label class="camera-btn">
          <input type="file" accept="image/*" capture="environment" onchange={onUploadFile} hidden />
          <span aria-hidden="true">📷</span> {$t('receipts.take_photo')}
        </label>
        {#if uploadFile}<span class="picked-file" title={uploadFile.name}>{uploadFile.name}</span>{/if}
      </div>

      <div class="mode-toggle" role="group" aria-label={$t('receipts.upload_link_mode')}>
        <button type="button" class:active={uploadMode==='existing'} onclick={()=>uploadMode='existing'} disabled={txs.length===0}>{$t('receipts.upload_existing')}</button>
        <button type="button" class:active={uploadMode==='new'} onclick={()=>uploadMode='new'}>{$t('receipts.upload_new')}</button>
      </div>

      {#if uploadMode==='existing'}
        {#if txs.length===0}
          <p class="hint">{$t('receipts.upload_no_tx')}</p>
        {:else}
          <label class="fld">{$t('receipts.upload_select_tx')}
            <select bind:value={linkTxId}>
              <option value="">—</option>
              {#each txs as tx (tx.id)}<option value={String(tx.id)}>{tx.name} · {formatCurrency(tx.amount)} · {formatDateShort(tx.date)}</option>{/each}
            </select>
          </label>
        {/if}
      {:else}
        <div class="edit-grid">
          <label class="full">{$t('receipts.form_name')}<input type="text" bind:value={newTx.name} maxlength={100} /></label>
          <label>{$t('receipts.form_amount')}<input type="number" step="0.01" bind:value={newTx.amount} /></label>
          <label>{$t('receipts.form_type')}
            <select bind:value={newTx.type}><option value="Gasto">{$t('receipts.type_expense')}</option><option value="Ingreso">{$t('receipts.type_income')}</option></select>
          </label>
          <label>{$t('receipts.form_account')}
            <select bind:value={newTx.accountId}>{#each accounts as a (a.id)}<option value={String(a.id)}>{a.name}</option>{/each}</select>
          </label>
          <label>{$t('receipts.form_category')}
            <select bind:value={newTx.categoryId}>{#each categories as c (c.id)}<option value={String(c.id)}>{c.name}</option>{/each}</select>
          </label>
          <label class="full">{$t('receipts.form_date')}<DatePicker bind:value={newTx.date} showTime={true} /></label>
        </div>
      {/if}

      <div class="upload-actions">
        <button class="ghost" onclick={closeUpload} disabled={uploading}>{$t('receipts.cancel')}</button>
        <button class="upload-btn" onclick={submitUpload} disabled={uploading}>{uploading?$t('receipts.uploading'):$t('receipts.upload_confirm')}</button>
      </div>
    </div>
  </div>
</div>
{/if}

{#if selected}
<div class="overlay" role="presentation" onclick={close} transition:scrim>
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="modal receipt-detail-modal" role="dialog" aria-modal="true" tabindex="-1" onclick={(e)=>e.stopPropagation()} transition:modalPanel>
    <div class="detail-head">
      <div><p class="eyebrow">{$t('receipts.eyebrow_document')}</p><h2>{selected.merchant??selected.filename}</h2><span class="muted">{selected.filename}</span></div>
      <button class="close" onclick={close} aria-label={$t('common.close')}>×</button>
    </div>
      <div class="receipt-toolbar">
        {#if editing}
          <button class="reanalyze" onclick={saveEdit} disabled={saving}><Icon name="save" size={16} />{saving?$t('receipts.saving'):$t('receipts.save')}</button>
          <button class="ghost" onclick={cancelEdit} disabled={saving}>{$t('receipts.cancel')}</button>
        {:else}
          <button class="ghost" onclick={startEdit}><Icon name="pencil" size={16} />{$t('receipts.edit')}</button>
          <button class="reanalyze" onclick={()=>analyze(selected!.attachmentId)} disabled={analyzing===selected.attachmentId}><Icon name="refresh-cw" size={16} />{analyzing===selected.attachmentId?$t('receipts.analyzing'):$t('receipts.reanalyze')}</button>
          <button class="ghost" onclick={download}><Icon name="download" size={16} />{$t('receipts.download')}</button>
          <button class="danger" onclick={remove} disabled={deleting}><Icon name="trash" size={16} />{$t('receipts.delete')}</button>
        {/if}
      </div>
    {#if selected.error}<div class="error">{selected.error}</div>{/if}
    <div class="detail-body">
      <div class="detail-info">
        {#if selected.transactionName && !editing}
          {#if mismatch}
            <div class="alert-mismatch">⚠ {$t('receipts.amount_mismatch', { receipt: selected.total!==null?formatCurrency(selected.total):'—', transaction: selected.transactionAmount!==null?formatCurrency(selected.transactionAmount):'—' })}</div>
          {:else}
            <div class="alert-match">✓ {$t('receipts.amount_match')}</div>
          {/if}
        {/if}
        {#if editing}
          <div class="edit-grid">
            <label>{$t('receipts.col_merchant')}<input type="text" bind:value={form.merchant} /></label>
            <label>{$t('receipts.field_date')}<DatePicker bind:value={form.receiptDate} /></label>
            <label>{$t('receipts.field_subtotal')}<input type="number" step="0.01" bind:value={form.subtotal} /></label>
            <label>{$t('receipts.field_tax')}<input type="number" step="0.01" bind:value={form.tax} /></label>
            <label>{$t('receipts.field_total')}<input type="number" step="0.01" bind:value={form.total} /></label>
            <label>{$t('receipts.field_rfc')}<input type="text" bind:value={form.issuerRfc} /></label>
            <label class="full">{$t('receipts.field_uuid')}<input type="text" bind:value={form.uuid} /></label>
          </div>
        {:else}
          <div class="detail-grid">
            <div><span>{$t('receipts.field_date')}</span><strong>{selected.receiptDate?formatDateShort(selected.receiptDate):'—'}</strong></div>
            <div class="receipt-total"><span>{$t('receipts.field_total')}</span><strong class:bad-value={mismatch}>{selected.total!==null?formatCurrency(selected.total):'—'}</strong></div>
            <div><span>{$t('receipts.field_subtotal')}</span><strong>{selected.subtotal!==null?formatCurrency(selected.subtotal):'—'}</strong></div>
            <div><span>{$t('receipts.field_tax')}</span><strong>{selected.tax!==null?formatCurrency(selected.tax):'—'}</strong></div>
            <div><span>{$t('receipts.field_rfc')}</span><strong>{selected.rfc??'—'}</strong></div>
            <div class="receipt-uuid" class:has-uuid={Boolean(selected.uuid)}><span>{$t('receipts.field_uuid')}</span><strong class="mono">{selected.uuid??'—'}</strong></div>
            <div><span>{$t('receipts.field_source')}</span><strong>{source(selected.sourceType)}</strong></div>
            <div><span>{$t('receipts.field_confidence')}</span><strong>{Math.round(selected.confidence*100)}%</strong></div>
          </div>
          {#if selected.rawText}
            <details class="raw-ocr">
              <summary>{$t('receipts.raw_text')}</summary>
              <pre>{selected.rawText}</pre>
            </details>
          {/if}
          {#if selected.transactionName}<div class="match" class:match-bad={mismatch}><span>{$t('receipts.related_tx')}</span><strong>{selected.transactionName} · {selected.transactionAmount!==null?formatCurrency(selected.transactionAmount):''}</strong></div>{/if}
          {#if !selected.transactionId && selected.total!==null}
            <div class="create-tx-row"><button class="reanalyze" onclick={openCreateTx}>{$t('receipts.create_tx')}</button><span class="hint">{$t('receipts.create_tx_hint')}</span></div>
          {/if}
          {#if selected.items.length}
            <section class="items">
              <h3>{$t('receipts.items_section')}</h3>
              {#each selected.items as item}
                <div class="item item-cat">
                  <span class="item-desc">{item.description}</span>
                  <select class="item-cat-select" value={item.categoryId!=null?String(item.categoryId):''} onchange={(e)=>setItemCat(item.id,(e.currentTarget as HTMLSelectElement).value)} aria-label={$t('receipts.item_category')}>
                    <option value="">{$t('receipts.item_no_category')}</option>
                    {#each categories as c (c.id)}<option value={String(c.id)}>{c.name}</option>{/each}
                  </select>
                  <strong>{item.total!==null?formatCurrency(item.total):'—'}</strong>
                </div>
              {/each}
              <p class="hint">{$t('receipts.items_split_hint')}</p>
            </section>
          {/if}
        {/if}
      </div>
      <div class="detail-preview">
        <h3>{$t('receipts.file_section')}</h3>
        {#if previewError}
          <div class="preview-empty">{$t('receipts.preview_error')}</div>
        {:else if previewUrl&&selected.mimeType.startsWith('image/')}
          <img src={previewUrl} alt="Vista previa del comprobante"/>
        {:else if previewUrl&&selected.mimeType==='application/pdf'}
          <iframe src={previewUrl} title="Vista previa del PDF"></iframe>
          <a class="open-tab" href={previewUrl} target="_blank" rel="noopener">{$t('receipts.open_new_tab')} ↗</a>
        {:else if previewUrl}
          <a class="open-tab" href={previewUrl} target="_blank" rel="noopener">{$t('receipts.open_new_tab')} ↗</a>
        {:else}
          <div class="preview-empty">…</div>
        {/if}
      </div>
    </div>
  </div>
</div>
{/if}

{#if showCreateTx && selected}
<div class="overlay" role="presentation" onclick={closeCreateTx} transition:scrim>
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="modal modal-sm" role="dialog" aria-modal="true" tabindex="-1" onclick={(e)=>e.stopPropagation()} transition:modalPanel>
    <div class="detail-head">
      <div><p class="eyebrow">{$t('receipts.page_eyebrow')}</p><h2>{$t('receipts.create_tx')}</h2></div>
      <button class="close" onclick={closeCreateTx}>×</button>
    </div>
    <div class="upload-form">
      <div class="ctx-summary">
        <div><span>{$t('receipts.col_merchant')}</span><strong>{selected.merchant??'—'}</strong></div>
        <div><span>{$t('receipts.field_total')}</span><strong>{selected.total!==null?formatCurrency(selected.total):'—'}</strong></div>
      </div>
      <label class="fld">{$t('receipts.form_account')}
        <select bind:value={ctxAccountId}>{#each accounts as a (a.id)}<option value={String(a.id)}>{a.name}</option>{/each}</select>
      </label>
      <label class="fld">{$t('receipts.form_category')}
        <select bind:value={ctxCategoryId}>{#each categories as c (c.id)}<option value={String(c.id)}>{c.name}</option>{/each}</select>
      </label>
      <p class="hint">{$t('receipts.create_tx_split_hint')}</p>
      <div class="upload-actions">
        <button class="ghost" onclick={closeCreateTx} disabled={creatingTx}>{$t('receipts.cancel')}</button>
        <button class="upload-btn" onclick={submitCreateTx} disabled={creatingTx}>{creatingTx?$t('receipts.saving'):$t('receipts.create_tx_confirm')}</button>
      </div>
    </div>
  </div>
</div>
{/if}
<style>
.camera-row{display:flex;align-items:center;gap:.6rem;margin:.5rem 0 .25rem;flex-wrap:wrap}
.camera-btn{display:inline-flex;align-items:center;gap:.4rem;padding:.5rem .8rem;background:var(--bg-surface);border:1px solid var(--border-default);border-radius:var(--radius-md);color:var(--text-secondary);font-size:.78rem;cursor:pointer;min-height:44px}
.camera-btn:hover{background:var(--bg-hover);color:var(--text-primary)}
.picked-file{font-size:.72rem;color:var(--text-muted);max-width:60%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.create-tx-row{display:flex;align-items:center;gap:.6rem;margin:.75rem 0}
.item-cat{display:grid;grid-template-columns:1fr auto auto;gap:.5rem;align-items:center}
.item-cat-select{background:var(--bg-surface);border:1px solid var(--border-default);color:var(--text-primary);border-radius:var(--radius-md);padding:.3rem .45rem;font-size:.7rem;max-width:180px}
.ctx-summary{display:flex;gap:1.5rem;margin-bottom:.75rem}.ctx-summary div{display:flex;flex-direction:column;gap:.15rem}.ctx-summary span{font-size:.6rem;text-transform:uppercase;color:var(--text-muted)}.ctx-summary strong{color:var(--text-primary);font-size:.85rem}
.page{width:100%;margin:0}.header{display:flex;justify-content:space-between;gap:1rem;align-items:flex-start;margin-bottom:1.25rem}.eyebrow{margin:0 0 .25rem;font-size:.65rem;letter-spacing:.1em;font-weight:700;color:var(--accent-green)}h1{margin:0;font-size:1.45rem;color:var(--text-primary)}h2{margin:.1rem 0;font-size:1.05rem;color:var(--text-primary)}h3{font-size:.78rem;color:var(--text-secondary);margin:0 0 .65rem;text-transform:uppercase;letter-spacing:.05em}.subtitle,.muted{margin:.25rem 0 0;color:var(--text-muted);font-size:.78rem}.stats{display:flex;gap:.5rem;flex-wrap:wrap}.stats span{background:var(--bg-surface);border:1px solid var(--border-default);padding:.45rem .65rem;border-radius:var(--radius-md);font-size:.7rem;color:var(--text-secondary)}.toolbar{display:flex;gap:.5rem;margin-bottom:.75rem}input{flex:1;max-width:420px;background:var(--bg-surface);border:1px solid var(--border-default);color:var(--text-primary);border-radius:var(--radius-md);padding:.55rem .7rem;outline:none}button{border:1px solid var(--border-default);border-radius:var(--radius-md);padding:.5rem .7rem;font-size:.72rem;cursor:pointer}button:disabled{opacity:.5}.secondary,.view{background:var(--bg-surface);color:var(--text-secondary)}.analyze{background:rgba(59,130,246,.12);color:#93c5fd;border-color:rgba(59,130,246,.3)}.upload-btn{background:var(--accent-green);color:#fff;border-color:var(--accent-green);font-weight:600;white-space:nowrap}.upload-btn:hover:not(:disabled){opacity:.9}.upload-btn:disabled{opacity:.55;cursor:not-allowed}.danger{background:rgba(239,68,68,.12);color:#fca5a5;border-color:rgba(239,68,68,.3);white-space:nowrap;height:fit-content}.open-tab{display:inline-block;margin-top:.5rem;font-size:.72rem;color:#93c5fd;text-decoration:none}.open-tab:hover{text-decoration:underline}.table-card{background:var(--bg-card);border:1px solid var(--border-default);border-radius:var(--radius-lg);overflow:hidden}.table-wrap{overflow:auto}table{width:100%;border-collapse:collapse;min-width:980px}th{text-align:left;padding:.65rem .8rem;font-size:.62rem;text-transform:uppercase;letter-spacing:.05em;color:var(--text-muted);background:var(--bg-surface);border-bottom:1px solid var(--border-default)}td{padding:.7rem .8rem;border-bottom:1px solid var(--border-subtle);color:var(--text-secondary);font-size:.72rem;white-space:nowrap}tr:last-child td{border-bottom:0}tr.clickable{cursor:pointer}tr.clickable:hover td{background:var(--bg-hover)}.merchant{color:var(--text-primary);font-weight:600}.filename{max-width:220px;overflow:hidden;text-overflow:ellipsis}.amount{color:var(--text-primary)}.status{display:inline-flex;padding:.22rem .42rem;border-radius:999px;background:rgba(148,163,184,.1);color:var(--text-muted);font-size:.6rem}.status.ok{color:#86efac;background:rgba(34,197,94,.1)}.status.bad{color:#fca5a5;background:rgba(239,68,68,.1)}.empty{min-height:240px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:.35rem;color:var(--text-muted);font-size:.75rem}.empty strong{color:var(--text-secondary);font-size:.85rem}.error{margin:.6rem 0;padding:.65rem .75rem;background:rgba(239,68,68,.08);border:1px solid rgba(239,68,68,.2);color:#fca5a5;border-radius:var(--radius-md);font-size:.72rem}.overlay{position:fixed;inset:0;background:rgba(0,0,0,.58);z-index:250;display:flex;align-items:center;justify-content:center;padding:1.5rem}.modal{position:relative;z-index:260;width:100%;max-width:1120px;max-height:calc(100vh - 3rem);overflow:auto;background:var(--bg-default);border:1px solid var(--border-default);border-radius:var(--radius-lg);padding:1.5rem;box-shadow:0 24px 70px rgba(0,0,0,.45)}.detail-head{display:flex;justify-content:space-between;gap:1rem;margin-bottom:1rem}.reanalyze{background:rgba(59,130,246,.12);color:#93c5fd;border:1px solid rgba(59,130,246,.3);border-radius:var(--radius-md);padding:.4rem .7rem;font-size:.72rem;cursor:pointer;white-space:nowrap;height:fit-content}.reanalyze:disabled{opacity:.5;cursor:default}.ghost{background:var(--bg-surface);color:var(--text-secondary);white-space:nowrap;height:fit-content}
.detail-body{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);gap:1.5rem;align-items:start}.detail-info{min-width:0}.detail-preview{min-width:0;position:sticky;top:0}
.edit-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:.7rem;margin-bottom:.5rem}.edit-grid label{display:flex;flex-direction:column;gap:.25rem;font-size:.6rem;text-transform:uppercase;letter-spacing:.04em;color:var(--text-muted)}.edit-grid label.full{grid-column:1 / -1}.edit-grid input{background:var(--bg-surface);border:1px solid var(--border-default);color:var(--text-primary);border-radius:var(--radius-md);padding:.45rem .55rem;font-size:.8rem;outline:none;max-width:none}
@media (max-width:820px){.detail-body{grid-template-columns:1fr}}
.modal-sm{max-width:520px}.upload-form{display:flex;flex-direction:column;gap:.85rem}.fld{display:flex;flex-direction:column;gap:.3rem;font-size:.65rem;text-transform:uppercase;letter-spacing:.04em;color:var(--text-muted)}.fld input,.fld select{background:var(--bg-surface);border:1px solid var(--border-default);color:var(--text-primary);border-radius:var(--radius-md);padding:.5rem .6rem;font-size:.8rem;outline:none;max-width:none}.mode-toggle{display:flex;gap:.4rem}.mode-toggle button{flex:1;background:var(--bg-surface);color:var(--text-secondary);padding:.5rem;font-size:.75rem}.mode-toggle button.active{background:rgba(59,130,246,.15);color:#93c5fd;border-color:rgba(59,130,246,.35)}.mode-toggle button:disabled{opacity:.4;cursor:not-allowed}.hint{font-size:.75rem;color:var(--text-muted);margin:0}.upload-actions{display:flex;justify-content:flex-end;gap:.5rem;margin-top:.4rem}.edit-grid label select,.edit-grid label input{background:var(--bg-surface);border:1px solid var(--border-default);color:var(--text-primary);border-radius:var(--radius-md);padding:.45rem .55rem;font-size:.8rem;outline:none;max-width:none}
.alert-mismatch{display:flex;gap:.4rem;align-items:flex-start;padding:.6rem .75rem;margin-bottom:.85rem;background:rgba(239,68,68,.1);border:1px solid rgba(239,68,68,.3);border-radius:var(--radius-md);color:var(--accent-red);font-size:.72rem;line-height:1.4}
.alert-match{display:flex;gap:.4rem;align-items:center;padding:.5rem .75rem;margin-bottom:.85rem;background:rgba(34,197,94,.08);border:1px solid rgba(34,197,94,.2);border-radius:var(--radius-md);color:var(--accent-green);font-size:.72rem}
.bad-value{color:var(--accent-red)!important}.match-bad{background:rgba(239,68,68,.07)!important;border-color:rgba(239,68,68,.2)!important}.match-bad strong{color:var(--accent-red)!important}.close{background:transparent;border:0;color:var(--text-muted);font-size:1.5rem}.detail-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:.6rem;margin-bottom:.8rem}.detail-grid>div{background:var(--bg-card);border:1px solid var(--border-default);border-radius:var(--radius-md);padding:.7rem .8rem}.detail-grid span{display:block;color:var(--text-muted);font-size:.6rem;text-transform:uppercase;margin-bottom:.2rem}.detail-grid strong{color:var(--text-primary);font-size:.75rem;word-break:break-word}.mono{font-family:monospace;font-size:.62rem!important}.match{padding:.7rem;background:rgba(34,197,94,.07);border:1px solid rgba(34,197,94,.15);border-radius:var(--radius-md);margin-bottom:1rem}.match span{display:block;color:var(--text-muted);font-size:.6rem;text-transform:uppercase}.match strong{color:var(--accent-green);font-size:.72rem}.items{margin:1rem 0}.item{display:flex;justify-content:space-between;gap:1rem;padding:.5rem 0;border-bottom:1px solid var(--border-subtle);font-size:.72rem;color:var(--text-secondary)}.item strong{color:var(--text-primary)}.detail-preview img,.detail-preview iframe{width:100%;max-height:70vh;border:1px solid var(--border-default);border-radius:var(--radius-md);background:#fff;object-fit:contain}.detail-preview iframe{height:70vh}.preview-empty{min-height:180px;display:flex;align-items:center;justify-content:center;border:1px dashed var(--border-default);border-radius:var(--radius-md);color:var(--text-muted);font-size:.7rem}
.raw-ocr{margin:.4rem 0 .8rem;border:1px solid var(--border-default);border-radius:var(--radius-md);background:var(--bg-card)}.raw-ocr summary{cursor:pointer;padding:.55rem .8rem;color:var(--text-muted);font-size:.72rem;user-select:none}.raw-ocr pre{margin:0;padding:.6rem .8rem;border-top:1px solid var(--border-default);max-height:220px;overflow:auto;white-space:pre-wrap;word-break:break-word;font-size:.7rem;line-height:1.35;color:var(--text-secondary)}
/* Drag & drop overlay + multi-file upload (issue #17). pointer-events:none keeps the overlay from swallowing drag events. */
.drop-overlay{position:fixed;inset:0;z-index:400;display:flex;align-items:center;justify-content:center;padding:1.5rem;background:rgba(11,17,24,.72);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);pointer-events:none}
.drop-card{display:flex;flex-direction:column;align-items:center;gap:.4rem;text-align:center;padding:2.2rem 2.6rem;max-width:26rem;border:2px dashed var(--accent-green);border-radius:var(--radius-lg);background:var(--bg-card);color:var(--text-secondary);font-size:.78rem}
.drop-card strong{color:var(--text-primary);font-size:1.05rem}.drop-icon{font-size:1.6rem;color:var(--accent-green)}
.multi-btn{display:inline-flex;align-items:center;justify-content:center;border:1px solid var(--border-default);border-radius:var(--radius-md);padding:.5rem .7rem;font-size:.72rem;cursor:pointer;background:var(--bg-surface);color:var(--text-secondary);white-space:nowrap}
.multi-btn:hover:not(.disabled){background:var(--bg-hover);color:var(--text-primary)}.multi-btn.disabled{opacity:.5;cursor:not-allowed}
.batch-panel{margin:0 0 .75rem;padding:.7rem .85rem;border:1px solid var(--border-default);border-radius:var(--radius-lg);background:var(--bg-card)}
.batch-head{display:flex;align-items:center;gap:.6rem;margin-bottom:.45rem;font-size:.78rem;color:var(--text-secondary)}.batch-head strong{color:var(--text-primary)}.batch-head .secondary{margin-left:auto}
.batch-panel ul{list-style:none;margin:0;padding:0;max-height:14rem;overflow:auto}
.batch-panel li{display:flex;justify-content:space-between;gap:.8rem;padding:.3rem 0;border-top:1px solid var(--border-subtle);font-size:.72rem}
.b-name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--text-primary)}.b-state{flex-shrink:0;color:var(--text-muted)}
.b-done .b-state{color:var(--accent-green)}.b-failed .b-state,.b-analysis_failed .b-state{color:var(--accent-orange)}.b-rejected .b-state{color:var(--accent-red)}
.b-uploading .b-state,.b-analyzing .b-state{color:var(--accent-blue)}
@media (prefers-reduced-motion:no-preference){.drop-card{animation:dropIn .15s ease-out}}
@keyframes dropIn{from{opacity:0;transform:scale(.97)}to{opacity:1;transform:scale(1)}}
/* Phones: stack the header (title + stats) and let the toolbar wrap so the
   search field and buttons don't overflow the viewport width. */
@media (max-width:640px){
  .header{flex-direction:column;align-items:stretch;gap:.5rem}
  .stats{flex-wrap:wrap;gap:.5rem 1rem}
  .toolbar{flex-wrap:wrap}
  .toolbar input{flex:1 1 100%}
}

.receipt-detail-modal .detail-head > div { min-width: 0; overflow-wrap: anywhere; }
.receipt-toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: .75rem;
  padding-bottom: 1rem;
  margin-bottom: 1.25rem;
  border-bottom: 1px solid var(--border-default);
}
.receipt-toolbar > button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: .5rem;
  padding: .55rem .9rem;
  min-height: 38px;
  font-size: .8125rem;
  font-weight: 600;
}
.receipt-toolbar > .danger { margin-inline-start: auto; color: var(--accent-red); }
.receipt-toolbar > .reanalyze { color: var(--accent-blue); }
.receipt-toolbar > button:enabled:hover { border-color: currentColor; }
.receipt-toolbar > button:focus-visible { outline: 2px solid currentColor; outline-offset: 3px; }
.receipt-detail-modal .create-tx-row { flex-wrap: wrap; gap: .75rem; margin-top: 1rem; }
.receipt-detail-modal .create-tx-row button { min-height: 38px; padding-inline: .9rem; font-size: .8125rem; }
@media (max-width: 600px) {
  .receipt-detail-modal { padding: 1rem; }
  .receipt-toolbar { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .625rem; }
  .receipt-toolbar > button { min-height: 44px; padding-inline: .375rem; white-space: normal; overflow-wrap: anywhere; }
  .receipt-toolbar > .danger { margin-inline-start: 0; }
  .receipt-detail-modal .detail-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .receipt-detail-modal .detail-grid > div { min-width: 0; padding: .625rem; overflow-wrap: anywhere; }
  .receipt-detail-modal .create-tx-row button { width: 100%; min-height: 44px; }
}
</style>
