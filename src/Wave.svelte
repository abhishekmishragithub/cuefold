<script>
  import { onMount } from 'svelte'
  export let samples
  export let analyser
  export let position
  export let live
  let canvas,
    width = 600,
    height = 68,
    volume = 0
  function draw(data, progress, w, h, meter) {
    if (!canvas) return
    const ctx = canvas.getContext('2d'),
      scale = window.devicePixelRatio || 1
    canvas.width = w * scale
    canvas.height = h * scale
    ctx.scale(scale, scale)
    const bars = Math.floor(w / 4),
      mid = h / 2
    for (let j = 0; j < bars; j++) {
      let peak = 0
      if (data?.length) {
        const from = Math.floor((j * data.length) / bars),
          to = Math.floor(((j + 1) * data.length) / bars)
        for (let k = from; k < to; k++) peak = Math.max(peak, Math.abs(data[k]))
      }
      const size = Math.max(2, Math.min(1, peak ** 0.68) * h)
      ctx.fillStyle = meter
        ? '#e82447'
        : !data
          ? '#bcc0c2'
          : j / bars < progress
            ? '#2053e8'
            : '#657188'
      ctx.fillRect(j * 4 + 1, mid - size / 2, 2, size)
    }
  }
  $: if (!live) draw(samples, position, width, height, false)
  onMount(() => {
    let id,
      stream = [],
      values = new Float32Array(2048)
    function tick() {
      if (analyser && live) {
        analyser.getFloatTimeDomainData(values)
        let high = 0
        for (let v of values) high = Math.max(high, Math.abs(v))
        stream.push(high)
        if (stream.length > width / 4) stream.shift()
        let history = new Float32Array(Math.floor(width / 4))
        history.set(stream.slice(-history.length), Math.max(0, history.length - stream.length))
        draw(history, 0, width, height, true)
        volume = Math.max(-60, Math.round(20 * Math.log10(high + 0.000001)))
      } else if (stream.length) stream = []
      id = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(id)
  })
</script>

<div class="wave" bind:clientWidth={width} bind:clientHeight={height}>
  <canvas bind:this={canvas} aria-hidden="true"></canvas>
  {#if live}<span class:hot={volume >= -2}>{volume >= -2 ? 'Peak! ' : ''}{volume} dB</span>{/if}
</div>

<style>
  .wave {
    width: 100%;
    height: var(--wave-height, 62px);
    position: relative;
    overflow: hidden;
  }
  canvas {
    width: 100%;
    height: 100%;
    position: absolute;
    inset: 0;
  }
  span {
    font-size: 11px;
    position: absolute;
    top: 2px;
    right: 0;
    background: white;
    padding: 2px;
  }
  .hot {
    color: #c21839;
    font-weight: bold;
  }
</style>
