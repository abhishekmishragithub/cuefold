<script>
  import { onMount, tick } from 'svelte'
  import { examples } from './examples.js'
  import { parse, pad, slug, time, count, spoken, makeProject } from './script.js'
  import { unzipSync, strFromU8 } from 'fflate'
  import { load, save } from './store.js'
  import { rate, mix, download, decode, crop, wav } from './audio.js'
  import Wave from './Wave.svelte'
  import Mic from '@lucide/svelte/icons/mic'
  import ChevronLeft from '@lucide/svelte/icons/chevron-left'
  import ChevronRight from '@lucide/svelte/icons/chevron-right'
  import ChevronDown from '@lucide/svelte/icons/chevron-down'
  import Download from '@lucide/svelte/icons/download'
  import Plus from '@lucide/svelte/icons/plus'
  import Play from '@lucide/svelte/icons/play'
  import Square from '@lucide/svelte/icons/square'
  import Pause from '@lucide/svelte/icons/pause'
  import Pencil from '@lucide/svelte/icons/pencil'
  import Book from '@lucide/svelte/icons/book-open'
  import Folder from '@lucide/svelte/icons/folder-open'
  import Check from '@lucide/svelte/icons/check'
  import X from '@lucide/svelte/icons/x'
  import Headphones from '@lucide/svelte/icons/headphones'
  import Settings from '@lucide/svelte/icons/settings-2'
  import Trash from '@lucide/svelte/icons/trash-2'
  import Upload from '@lucide/svelte/icons/upload'
  import List from '@lucide/svelte/icons/list'
  import ArrowRight from '@lucide/svelte/icons/arrow-right'
  import Clock from '@lucide/svelte/icons/clock-3'
  import Monitor from '@lucide/svelte/icons/monitor'
  import Scissors from '@lucide/svelte/icons/scissors'
  import Maximize from '@lucide/svelte/icons/maximize-2'
  import Minimize from '@lucide/svelte/icons/minimize-2'
  import Rotate from '@lucide/svelte/icons/rotate-ccw'
  import AudioLines from '@lucide/svelte/icons/audio-lines'
  let projects = [],
    project = sample(examples[0]),
    ready = false,
    storage = true,
    modal = '',
    dialog,
    focus = false
  let stage,
    rail,
    projectName = '',
    draft = '',
    mode = 'paragraph',
    error = '',
    message = '',
    editing = {},
    insert = false
  let speed = 145,
    size = 1,
    delay = 3,
    gap = 0.75,
    device = '',
    devices = [],
    pre = false
  let state = 'idle',
    elapsed = 0,
    left = 0,
    analyser,
    stream,
    rec,
    context,
    seq = 0,
    interval,
    startTime
  let player = null,
    playing = '',
    position = 0,
    fileInput,
    loading = false
  const nameOf = (p) => p.title || spoken(p.text)
  const info = () => ({ speed, size, delay, gap, pre })
  function sample(row) {
    return makeProject(row[0] + ' · ' + row[1], parse(row[3]))
  }
  $: parts = project.parts
  $: idx = project.at
  $: part = parts[idx]
  $: take = part.takes[part.choice]
  $: samples = take ? crop(take) : null
  $: completed = parts.filter((p) => p.takes.length).length
  $: total = parts.reduce((n, p) => n + count(p.text), 0)
  $: busy = state !== 'idle' || !ready || loading
  $: parsed = modal === 'new' ? parse(draft, mode) : []
  $: preview = part.text.split(/(\[[^\]\n]+\])/g).filter((t) => t.trim())
  $: ident = slug(project.name) + '-' + pad(idx + 1)
  function store() {
    if (!ready) return
    project.settings = info()
    projects = projects.map((p) => (p.id === project.id ? project : p))
    save(project).catch(() => (storage = false))
  }
  onMount(() => {
    load()
      .then((rows) => {
        if (rows.length) {
          projects = rows
          project = rows[0]
          applySettings(project.settings)
        } else projects = [project]
      })
      .catch(() => {
        storage = false
        projects = [project]
      })
      .finally(() => {
        ready = true
      })
    return () => {
      reset()
      silence()
    }
  })
  function applySettings(s) {
    if (s) ({ speed, size, delay, gap, pre } = s)
  }
  function silence() {
    if (player) {
      player.pause()
      URL.revokeObjectURL(player.src)
      player = null
    }
    playing = ''
    position = 0
  }
  function play(blob, kind) {
    const was = playing
    silence()
    if (was === kind) return
    player = new Audio(URL.createObjectURL(blob))
    playing = kind
    player.ontimeupdate = () => {
      if (player && playing === 'take') position = player.currentTime / player.duration || 0
    }
    player.onended = silence
    player.play().catch(() => {
      silence()
      error = 'Playback failed. Try downloading the take.'
    })
  }
  function listen(t, kind = 'take') {
    play(new Blob([wav([crop(t)])], { type: 'audio/wav' }), kind)
  }
  function open(key) {
    if (busy) return
    silence()
    error = ''
    message = ''
    modal = key
    if (key === 'new') {
      draft = ''
      projectName = ''
      mode = 'paragraph'
    }
    if (key === 'edit') {
      editing = { ...part }
      insert = false
    }
    if (key === 'rename') projectName = project.name
    if (key === 'settings') listMics()
    if (!dialog.open) dialog.showModal()
    tick().then(() => {
      dialog.scrollTop = 0
      dialog.querySelector('input[type=text]')?.focus()
    })
  }
  function close() {
    silence()
    dialog.close()
    modal = ''
    error = ''
    message = ''
  }
  function showPart(i) {
    if (busy || i < 0 || i >= parts.length) return
    close()
    project.at = i
    store()
    tick().then(() => {
      stage.scrollTop = 0
      rail?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' })
    })
  }
  function selectProject(p) {
    close()
    project = p
    projects = [p, ...projects.filter((o) => o.id !== p.id)]
    applySettings(p.settings)
    focus = false
    store()
    tick().then(() => {
      stage.scrollTop = 0
      if (rail) rail.scrollTop = 0
    })
  }
  async function removeProject() {
    if (!confirm('Delete this script and every take from this browser?')) return
    try {
      await save(project, true)
    } catch {
      storage = false
    }
    projects = projects.filter((p) => p.id !== project.id)
    selectProject(projects[0] || sample(examples[0]))
  }
  function applyPart() {
    if (!spoken(editing.text)) return
    if (insert) {
      project.parts.splice(idx + 1, 0, editing)
      project.at += 1
    } else project.parts[idx] = editing
    project = { ...project }
    close()
    store()
    stage.scrollTop = 0
  }
  function deletePart() {
    if (parts.length < 2 || !confirm('Delete this part and its takes?')) return
    project.parts.splice(idx, 1)
    project.at = Math.min(idx, project.parts.length - 1)
    project = { ...project }
    close()
    store()
  }
  async function importScript(file) {
    if (!file) return
    try {
      let text
      if (/\.docx$/i.test(file.name)) {
        if (file.size > 10000000) throw Error('Choose a DOCX file smaller than 10 MB.')
        const key = 'word/document.xml'
        const xml = unzipSync(new Uint8Array(await file.arrayBuffer()), {
          filter: (f) => f.name === key && f.originalSize < 5000000,
        })[key]
        if (!xml) throw Error('Could not read this Word document. Paste its text instead.')
        const raw = strFromU8(xml)
        if (/<!DOCTYPE/i.test(raw)) throw Error('Please paste this document as plain text.')
        const doc = new DOMParser().parseFromString(raw, 'application/xml')
        text = [...doc.getElementsByTagNameNS('*', 'p')]
          .map((p) => [...p.getElementsByTagNameNS('*', 't')].map((t) => t.textContent).join(''))
          .join('\n\n')
        if (!text.trim()) throw Error('No paragraphs found. Paste your script instead.')
      } else {
        if (file.size > 500000 || !/\.(txt|md|srt|vtt)$/i.test(file.name))
          throw Error('Choose a TXT, MD, SRT or VTT file under 500 KB.')
        text = await file.text()
      }
      if (text.includes('\u0000')) throw Error('Save as UTF-8 text and try again.')
      draft = text
      projectName = file.name.replace(/\.[^.]+$/, '')
      error = ''
    } catch (e) {
      error = e.message
    }
  }
  function selectTake(i) {
    silence()
    message = ''
    project.parts[idx].choice = i
    store()
  }
  function removeTake() {
    if (!confirm('Permanently delete this take?')) return
    silence()
    project.parts[idx].takes.splice(part.choice, 1)
    project.parts[idx].choice = Math.max(0, part.choice - 1)
    project = { ...project }
    store()
  }
  function trim(start, end) {
    silence()
    project.parts[idx].takes[part.choice] = { ...take, start, end }
    store()
  }
  async function listMics() {
    try {
      devices = (await navigator.mediaDevices.enumerateDevices()).filter(
        (d) => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'default',
      )
    } catch {
      devices = []
    }
  }
  function reset() {
    seq++
    clearInterval(interval)
    stream?.getTracks().forEach((t) => t.stop())
    stream = null
    analyser = null
    context?.close().catch(() => {})
    context = null
    rec = null
    state = 'idle'
    elapsed = 0
  }
  const wait = (ms) => new Promise((res) => setTimeout(res, ms))
  async function record() {
    if (state === 'saving' || loading || !ready) return
    if (state === 'live') {
      state = 'saving'
      rec.stop()
      return
    }
    if (state !== 'idle') {
      silence()
      reset()
      return
    }
    error = ''
    message = ''
    silence()
    let session = ++seq
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder)
        throw Error('Use an up-to-date browser on HTTPS, or import audio instead.')
      state = 'permission'
      stage.scrollTop = 0
      context = new AudioContext()
      context.resume().catch(() => {})
      const mic = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          autoGainControl: false,
          echoCancellation: false,
          noiseSuppression: false,
          ...(device ? { deviceId: { exact: device } } : {}),
        },
      })
      if (session !== seq) {
        mic.getTracks().forEach((t) => t.stop())
        return
      }
      stream = mic
      analyser = context.createAnalyser()
      analyser.fftSize = 2048
      context.createMediaStreamSource(mic).connect(analyser)
      if (pre && idx && parts[idx - 1].takes.length) {
        state = 'preroll'
        let p = parts[idx - 1],
          tail = crop(p.takes[p.choice]).slice(-2 * rate)
        play(new Blob([wav([tail])], { type: 'audio/wav' }), 'lead')
        await wait((tail.length / rate) * 1000 + 150)
        if (session !== seq) return
        silence()
      }
      state = 'countdown'
      for (left = delay; left > 0; left--) {
        await wait(1000)
        if (session !== seq) return
      }
      const chunks = []
      const mimeType = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find((t) =>
        MediaRecorder.isTypeSupported(t),
      )
      rec = new MediaRecorder(stream, {
        ...(mimeType ? { mimeType } : {}),
        audioBitsPerSecond: 192000,
      })
      rec.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data)
      }
      rec.onerror = () => {
        error = 'Recording interrupted. Check your microphone and try again.'
        reset()
      }
      rec.onstop = async () => {
        if (session !== seq) return
        state = 'saving'
        clearInterval(interval)
        stream?.getTracks().forEach((t) => t.stop())
        const blob = new Blob(chunks, { type: rec.mimeType })
        try {
          await addTake(blob)
        } catch (e) {
          error = 'Could not process this take. Saving the original file instead.'
          if (blob.size) download(blob, ident + (blob.type.includes('mp4') ? '.m4a' : '.webm'))
        } finally {
          reset()
        }
      }
      rec.start(1000)
      startTime = performance.now()
      state = 'live'
      interval = setInterval(() => {
        elapsed = (performance.now() - startTime) / 1000
      }, 80)
    } catch (e) {
      if (session !== seq) return
      error =
        e.name === 'NotAllowedError'
          ? 'Microphone access is blocked. Allow it in browser settings or import audio.'
          : e.name === 'NotFoundError'
            ? 'No microphone found. Connect one or import an audio file.'
            : e.message
      reset()
    }
  }
  async function addTake(blob) {
    const t = await decode(blob)
    let peak = 0
    for (const value of t.samples) peak = Math.max(peak, Math.abs(value))
    project.parts[idx].takes.push(t)
    project.parts[idx].choice = part.takes.length - 1
    project = { ...project }
    if (peak < 0.01) message = 'Very quiet take. Check your microphone.'
    else if (peak > 0.998) message = 'Peak near clipping. Try moving back a little.'
    else message = 'Take ' + part.takes.length + ' selected'
    store()
  }
  async function importTake(event) {
    const file = event.target.files[0]
    event.target.value = ''
    if (!file || busy) return
    silence()
    loading = true
    error = ''
    message = ''
    try {
      await addTake(file)
    } catch {
      error = 'Could not read that audio. Try a WAV, MP3 or M4A.'
    } finally {
      loading = false
    }
  }
  function exportMix(action) {
    try {
      const blob = mix(project, gap, action === 'zip')
      if (action === 'preview') return play(blob, 'mix')
      download(blob, slug(project.name) + (action === 'zip' ? '-takes.zip' : '.wav'))
    } catch {
      error = 'Unable to combine this much audio. Download individual takes instead.'
    }
  }
  function keys(e) {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || modal || !ready) return
    if (e.key === 'Escape') {
      if (state === 'countdown' || state === 'preroll' || state === 'permission') record()
      else if (playing) silence()
      else focus = false
      return
    }
    if (e.code === 'Space' && state !== 'idle') {
      e.preventDefault()
      record()
      return
    }
    if (busy || ['INPUT', 'SELECT', 'TEXTAREA', 'A'].includes(e.target.tagName)) return
    if (e.code === 'Space' && e.target.tagName !== 'BUTTON') {
      e.preventDefault()
      if (playing) silence()
      else record()
    }
    if (e.key.toLowerCase() === 'r') record()
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault()
      showPart(idx + (e.key === 'ArrowLeft' ? -1 : 1))
    }
  }
</script>

<svelte:window on:keydown={keys} />
<div class="studio" class:focus>
  <header>
    <div class="brand">
      <svg width="32" height="30" viewBox="0 0 32 30" fill="none" aria-hidden="true"
        ><path
          d="M2 12v6m6-11v16m6-20v24m6-18v12m6-8v4"
          stroke="currentColor"
          stroke-width="3.6"
          stroke-linecap="round"
        /></svg
      >Cuefold
    </div>
    <button class="project plain" disabled={busy} on:click={() => open('projects')}
      ><span>{project.name}</span><ChevronDown /></button
    >
    <div class="grow"></div>
    <button class="plain guide" disabled={busy} on:click={() => open('guide')} aria-label="Guide"
      ><Book /><span>Guide</span></button
    >
    <button class="outline new" disabled={busy} on:click={() => open('new')}
      ><Plus />New script</button
    >
    <button class="black" disabled={busy} on:click={() => open('export')}><Download />Export</button
    >
  </header>
  <aside>
    <div class="sidehead">
      <div class="row">
        <h2>Script</h2>
        <div class="grow"></div>
        <button
          class="plain mini"
          disabled={busy}
          on:click={() => open('rename')}
          title="Rename script"
          aria-label="Rename script"><Pencil /></button
        >
      </div>
      <div class="summary">
        {completed} of {parts.length} recorded <span>~{Math.ceil((total * 60) / speed)} sec</span>
      </div>
      <div class="progress"><i style:width={(completed / parts.length) * 100 + '%'}></i></div>
    </div>
    <nav bind:this={rail} aria-label="Script parts">
      {#each parts as p, i}
        <button
          class="item"
          aria-current={i === idx ? 'step' : undefined}
          disabled={busy}
          on:click={() => showPart(i)}
        >
          <span class="num">{pad(i + 1)}</span>
          <span class="label"
            ><strong>{nameOf(p)}</strong><small
              >{p.takes.length
                ? time(p.takes[p.choice].end - p.takes[p.choice].start) +
                  ' · Take ' +
                  (p.choice + 1)
                : count(p.text) + ' words'}</small
            ></span
          >
          {#if p.takes.length}<Check class="done" />{:else if idx === i}<AudioLines />{:else}<i
              class="circle"
            ></i>{/if}
        </button>
      {/each}
    </nav>
    <button
      class="plain add"
      disabled={busy}
      on:click={() => {
        open('edit')
        editing = { text: '', title: '', note: '', takes: [], choice: 0 }
        insert = true
      }}><Plus />Add part</button
    >
    <div class="sidelinks">
      <button class="plain" disabled={busy} on:click={() => open('projects')}
        ><Folder />My scripts</button
      >
      <button class="plain" disabled={busy} on:click={() => open('examples')}
        ><Book />Try an example</button
      >
      <div class="fine">
        <Monitor />{storage ? 'Saved in this browser' : 'Session only · export before leaving'}
      </div>
    </div>
  </aside>
  <main>
    <div class="tools row">
      <button class="plain partbtn" disabled={busy} on:click={() => open('parts')}
        ><List />Part {pad(idx + 1)} / {pad(parts.length)}</button
      >
      <button
        class="plain edit"
        disabled={busy}
        on:click={() => open('edit')}
        aria-label="Edit part"><Pencil /><span>Edit part</span></button
      >
      <div class="grow"></div>
      <button
        class="plain mini"
        aria-label="Smaller text"
        disabled={size <= 0.75 || busy}
        on:click={() => {
          size -= 0.125
          store()
        }}>A−</button
      >
      <button
        class="plain mini"
        aria-label="Larger text"
        disabled={size >= 1.5 || busy}
        on:click={() => {
          size += 0.125
          store()
        }}>A+</button
      >
      <button
        class="plain mini"
        aria-label="Focus mode"
        title="Focus mode"
        on:click={() => (focus = !focus)}
        >{#if focus}<Minimize />{:else}<Maximize />{/if}</button
      >
      <button
        class="plain mini"
        aria-label="Settings"
        title="Recording settings"
        disabled={busy}
        on:click={() => open('settings')}><Settings /></button
      >
    </div>
    <section class="reader" bind:this={stage} aria-label="Reading pane">
      <div class="page">
        <div class="meta">
          <span>{part.title || 'Part ' + pad(idx + 1)}</span><i></i>{count(part.text)} words<i
          ></i>~{Math.ceil((count(part.text) * 60) / speed)} sec
        </div>
        {#if part.note}<div class="direction">{part.note}</div>{/if}
        <div class="words" style:--scale={size}>
          {#each preview as text}
            {#if text.startsWith('[')}<span class="pause"
                ><Pause size={12} fill="currentColor" />{text.slice(1, -1)}</span
              >
            {:else}<span>{text.trim()}</span>{/if}
          {/each}
        </div>
      </div>
    </section>
    <section class="dock">
      {#if error || message || !storage}<div
          role="status"
          class="notice"
          class:warning={error || !storage}
        >
          {error ||
            (!storage ? 'Storage unavailable. Download your work before closing.' : message)}
        </div>{/if}
      <div class="meter row">
        <div class="status" class:hot={state !== 'idle'} aria-live="polite">
          {#if state === 'live'}<i></i> Recording
          {:else if state === 'countdown'}Start in {left}
          {:else if state === 'permission'}Allow mic
          {:else if state === 'preroll'}Lead-in
          {:else if state === 'saving' || loading}Saving…
          {:else if playing}Playing
          {:else if take}Take {part.choice + 1}
          {:else}<Mic />Ready{/if}
        </div>
        <div class="track">
          <Wave
            {samples}
            {analyser}
            live={state === 'live'}
            position={playing === 'take' ? position : 0}
          />
        </div>
        <span class="duration"
          >{time(state === 'live' ? elapsed : take ? take.end - take.start : 0)}</span
        >
      </div>
      <div class="transport">
        <button
          class="plain back"
          aria-label="Previous part"
          disabled={busy || idx === 0}
          on:click={() => showPart(idx - 1)}><ChevronLeft /><span>Previous</span></button
        >
        <button
          class="record"
          class:recording={state === 'live'}
          on:click={record}
          disabled={!ready || loading || state === 'saving'}
        >
          {#if state === 'live'}<Square fill="currentColor" />Stop
          {:else if state !== 'idle'}{state === 'saving' ? 'Saving…' : 'Cancel'}
          {:else}<i></i>{take ? 'Record again' : 'Record'} <kbd>R</kbd>{/if}
        </button>
        {#if idx === parts.length - 1}<button
            class="plain next"
            disabled={busy}
            on:click={() => open('export')}>Finish<Download /></button
          >
        {:else}<button class="plain next" disabled={busy} on:click={() => showPart(idx + 1)}
            ><span>Next part</span><ChevronRight /></button
          >{/if}
      </div>
      <div class="takebar row">
        {#if take}
          <button class="plain" disabled={busy} on:click={() => listen(take)}
            >{#if playing === 'take'}<Square />Stop{:else}<Play />Play{/if}</button
          >
          <button class="plain" disabled={busy} on:click={() => open('takes')}
            ><Headphones />{part.takes.length}
            {part.takes.length === 1 ? 'take' : 'takes'}<ChevronDown /></button
          >
          <button class="plain" disabled={busy} on:click={() => open('trim')}
            ><Scissors />Trim</button
          >
          <button
            class="plain mini"
            title="Save part"
            aria-label="Save part"
            disabled={busy}
            on:click={() =>
              download(new Blob([wav([samples])], { type: 'audio/wav' }), ident + '.wav')}
            ><Download /></button
          >
        {:else}
          <span class="hint"
            ><Clock />{delay ? delay + 's count-in' : 'No count-in'} · Read at your own pace</span
          >
        {/if}
        <div class="grow"></div>
        <button
          class="plain upload"
          title="Import audio for this part"
          aria-label="Import audio"
          disabled={busy}
          on:click={() => fileInput.click()}><Upload /><span>Import audio</span></button
        >
        <input
          hidden
          bind:this={fileInput}
          type="file"
          accept="audio/*,.mp4,.m4a,.webm"
          on:change={importTake}
        />
      </div>
    </section>
  </main>
</div>
<dialog bind:this={dialog} on:cancel={close} aria-labelledby="dialogtitle">
  <div class="row dialogtop">
    <h2 id="dialogtitle">
      {{
        new: 'New script',
        projects: 'My scripts',
        rename: 'Script details',
        parts: 'Script parts',
        takes: 'Choose a take',
        settings: 'Recording settings',
        guide: 'How to use Cuefold',
        examples: 'Try an example',
        export: 'Export',
        edit: insert ? 'Add part' : 'Edit part',
        trim: 'Trim take',
      }[modal]}
    </h2>
    <div class="grow"></div>
    <button class="plain mini" aria-label="Close" on:click={close}><X /></button>
  </div>
  {#if error}<div class="notice warning" role="alert">{error}</div>{/if}
  {#if modal === 'new'}
    <label
      >Script name<input
        type="text"
        placeholder="Untitled script"
        bind:value={projectName}
        maxlength="100"
      /></label
    >
    <label class="file"
      ><Upload />Open TXT, DOCX, MD, SRT or VTT<input
        type="file"
        accept=".txt,.docx,.md,.srt,.vtt"
        on:change={(e) => importScript(e.target.files[0])}
      /></label
    >
    <label
      >Or paste your script<textarea
        rows="7"
        bind:value={draft}
        placeholder={'Write a few lines here.\n[Pause]\nKeep reading at your pace.\n\nA blank line starts a new part.'}
      ></textarea></label
    >
    <p>
      Use [pause] for silent cues. Start a part with # for a title and &gt; for a direction, each on
      its own line.
    </p>
    <label
      >Split into parts<select bind:value={mode}
        ><option value="paragraph">Blank lines or subtitle cues</option><option value="short"
          >Short passages · automatic</option
        ><option value="line">One line per part</option></select
      ></label
    >
    <div class="row foot">
      <button class="plain" on:click={() => open('examples')}>Use an example</button>
      <div class="grow"></div>
      <button
        class="black"
        disabled={!parsed.length}
        on:click={() => selectProject(makeProject(projectName, parsed))}
        >Create {parsed.length} {parsed.length === 1 ? 'part' : 'parts'}<ArrowRight /></button
      >
    </div>
  {:else if modal === 'edit'}
    <label
      >Title<input
        type="text"
        bind:value={editing.title}
        placeholder="Optional"
        maxlength="80"
      /></label
    >
    <label
      >Direction · silent<input
        type="text"
        bind:value={editing.note}
        placeholder="Warm, like a voice note"
        maxlength="200"
      /></label
    >
    <label>Spoken text<textarea rows="6" bind:value={editing.text}></textarea></label>
    <p>
      Put stage directions in brackets, like [take a breath]. Your existing takes stay attached to
      this part.
    </p>
    <div class="row foot">
      {#if !insert && parts.length > 1}<button class="plain danger" on:click={deletePart}
          ><Trash />Delete part</button
        >{/if}
      <div class="grow"></div>
      <button class="black" disabled={!spoken(editing.text)} on:click={applyPart}
        >{insert ? 'Insert after ' + pad(idx + 1) : 'Save changes'}</button
      >
    </div>
  {:else if modal === 'parts'}
    <div class="row actions">
      <button class="outline" on:click={() => open('projects')}>My scripts</button><button
        class="outline"
        on:click={() => open('examples')}>Examples</button
      ><button
        class="outline"
        on:click={() => {
          open('edit')
          editing = { text: '', title: '', note: '', takes: [], choice: 0 }
          insert = true
        }}>Add part</button
      >
    </div>
    {#each parts as p, i}<button class="entry" on:click={() => showPart(i)}
        ><span>{pad(i + 1)}</span><strong>{nameOf(p)}</strong>{#if p.takes.length}<Check
          />{/if}</button
      >{/each}
  {:else if modal === 'projects'}
    <p>
      Scripts and takes are saved on this browser and device. Clearing site data removes them.
      Export important recordings.
    </p>
    {#each projects as p}<button class="entry" on:click={() => selectProject(p)}
        ><Folder /><strong>{p.name}</strong>{p.parts.length} parts {#if p.id === project.id}<Check
          />{/if}</button
      >{/each}
    <div class="row foot actions">
      <button class="outline" on:click={() => open('rename')}>Manage current</button><button
        class="outline"
        on:click={() => open('examples')}>Examples</button
      ><button class="black" on:click={() => open('new')}>New script</button>
    </div>
  {:else if modal === 'rename'}
    <label>Script name<input type="text" bind:value={projectName} maxlength="100" /></label>
    <div class="row foot">
      <button class="plain danger" on:click={removeProject}><Trash />Delete script</button>
      <div class="grow"></div>
      <button
        class="black"
        disabled={!projectName.trim()}
        on:click={() => {
          project.name = projectName.trim()
          store()
          close()
        }}>Save</button
      >
    </div>
  {:else if modal === 'examples'}
    <p>
      Try reading the same part twice. Change one thing on the second take, then listen back and
      pick the stronger read. Each example opens as a new script.
    </p>
    {#each examples as row}<button class="entry" on:click={() => selectProject(sample(row))}
        ><span><strong>{row[1]} · {row[0]}</strong><small>{row[2]}</small></span><ChevronRight
        /></button
      >{/each}
  {:else if modal === 'takes'}
    <p>The checked take is used for export. Listen before choosing.</p>
    {#each part.takes as t, i}
      <div class="entry">
        <button
          class="outline mini"
          aria-label={'Listen to take ' + (i + 1)}
          on:click={() => listen(t, 'listen' + i)}
          >{#if playing === 'listen' + i}<Square />{:else}<Play />{/if}</button
        >
        <strong>Take {i + 1}</strong>
        {time(t.end - t.start)}
        <button class="plain" on:click={() => selectTake(i)}
          >{#if i === part.choice}<Check />Selected{:else}Use take{/if}</button
        >
      </div>
    {/each}
    <div class="row foot">
      <button
        class="plain danger"
        on:click={() => {
          removeTake()
          if (!project.parts[project.at].takes.length) {
            close()
            message = ''
          }
        }}>Delete selected</button
      >
      <div class="grow"></div>
      <button class="black" on:click={close}>Done</button>
    </div>
  {:else if modal === 'trim' && take}
    <Wave {samples} {position} live={false} analyser={null} />
    <label
      >Start · {take.start.toFixed(2)} s<input
        type="range"
        min="0"
        max={take.end - 0.08}
        step=".01"
        value={take.start}
        on:input={(e) => trim(+e.target.value, take.end)}
      /></label
    >
    <label
      >End · {take.end.toFixed(2)} s<input
        type="range"
        min={take.start + 0.08}
        max={take.samples.length / rate}
        step=".01"
        value={take.end}
        on:input={(e) => trim(take.start, +e.target.value)}
      /></label
    >
    <p>Only the selected range plays and exports. Reset restores the full recording.</p>
    <div class="row foot">
      <button class="plain" on:click={() => trim(0, take.samples.length / rate)}
        ><Rotate />Reset</button
      ><button class="outline" on:click={() => listen(take)}>{playing ? 'Stop' : 'Listen'}</button>
      <div class="grow"></div>
      <button class="black" on:click={close}>Done</button>
    </div>
  {:else if modal === 'settings'}
    <label
      >Microphone<select bind:value={device}
        ><option value="">System default</option>{#each devices as d, i}<option value={d.deviceId}
            >{d.label || 'Microphone ' + (i + 1)}</option
          >{/each}</select
      ></label
    >
    <p>Additional devices appear after you grant microphone access.</p>
    <label
      >Count-in<select bind:value={delay}
        >{#each [0, 1, 3, 5] as n}<option value={n}>{n ? n + ' seconds' : 'Off'}</option
          >{/each}</select
      ></label
    >
    <label
      >Reading estimate · {speed} words per minute<input
        type="range"
        min="80"
        max="210"
        step="5"
        bind:value={speed}
      /></label
    >
    <label class="check"
      ><input type="checkbox" bind:checked={pre} />Play the last two seconds of the previous part
      before the count-in</label
    >
    <p>
      Try this with headphones to match your previous tone. The lead-in stays out of the recording.
    </p>
    <div class="row foot">
      <button class="plain" on:click={() => open('guide')}>Guide</button>
      <div class="grow"></div>
      <button
        class="black"
        on:click={() => {
          store()
          close()
        }}>Done</button
      >
    </div>
  {:else if modal === 'export'}
    <p>
      {completed} of {parts.length} parts recorded. {completed < parts.length
        ? 'Unrecorded parts will be skipped.'
        : ''} Each export uses your selected takes in script order.
    </p>
    <label
      >Silence between parts<select
        bind:value={gap}
        on:change={() => {
          silence()
          tick().then(store)
        }}
        >{#each [0, 0.25, 0.5, 0.75, 1, 1.5, 2, 3] as g}<option value={g}>{g} seconds</option
          >{/each}</select
      ></label
    >
    <div class="exports">
      <button class="outline" disabled={!completed} on:click={() => exportMix('preview')}
        ><Play />{playing ? 'Stop preview' : 'Preview voiceover'}</button
      >
      <button class="black" disabled={!completed} on:click={() => exportMix('wav')}
        ><Download />Combined WAV</button
      >
      <button class="outline" disabled={!completed} on:click={() => exportMix('zip')}
        ><Download />Individual WAVs · ZIP</button
      >
      <button
        class="plain"
        on:click={() =>
          download(
            new Blob(
              [
                parts
                  .map((p) =>
                    [p.title ? '# ' + p.title : '', p.note ? '> ' + p.note : '', p.text]
                      .filter(Boolean)
                      .join('\n'),
                  )
                  .join('\n\n'),
              ],
              { type: 'text/plain' },
            ),
            slug(project.name) + '.txt',
          )}>Save script as text</button
      >
    </div>
    <p>
      48 kHz · 16-bit mono. The gap only applies to the combined WAV. Trim each take to remove
      unwanted silence.
    </p>
  {:else if modal === 'guide'}
    <h3>1. Bring your script</h3>
    <p>
      Open New script to paste or load a file. Group sentences that share a tone. Use a blank line
      when the energy changes.
    </p>
    <h3>2. Read the large type</h3>
    <p>
      The small cues are silent. Pause as long as you need. Use focus mode to hide the sidebar.
      Nothing advances on a timer.
    </p>
    <h3>3. Record one part at a time</h3>
    <p>
      Allow the microphone, wait for Recording and stop after your line. Use headphones and silence
      notifications. Already recorded? Import audio for the current part.
    </p>
    <h3>4. Listen and choose</h3>
    <p>
      Record again for an alternative. Choose a take, trim breaths and export one WAV or separate
      files. Recordings stay in this browser. Save a copy before clearing site data.
    </p>
    <p><kbd>R</kbd> Record or stop　 <kbd>←</kbd> <kbd>→</kbd> Switch parts</p>
    <div class="row foot">
      <button class="outline" on:click={() => open('examples')}>Try an example</button>
      <div class="grow"></div>
      <button class="black" on:click={close}>Got it</button>
    </div>
  {/if}
</dialog>
