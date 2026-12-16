import { toPng, toJpeg, toSvg } from 'html-to-image'
import { jsPDF } from 'jspdf'
import type { Node as RfNode } from '@xyflow/react'
import { getNodesBounds, getViewportForBounds } from '@xyflow/react'

export type ExportFormat = 'png' | 'jpeg' | 'svg' | 'pdf'

/**
 * Captures the React Flow canvas as a visual asset.
 *
 * To get a clean, full-content snapshot (independent of the current pan/zoom
 * and without UI overlays like controls/minimap), we:
 *   1. Find the .react-flow__viewport element inside the provided pane ref.
 *   2. Compute the bounding box of all nodes and a viewport transform that
 *      fits them into a fixed-size image with padding.
 *   3. Temporarily override the viewport transform, render, then restore.
 */
export interface ExportOptions {
  format: ExportFormat
  fileName?: string
  // Rasterization (ignored for svg)
  pixelRatio?: number
  // Background color for raster exports (png/jpeg/pdf)
  backgroundColor?: string
  // Target image width for fit-to-content rendering
  width?: number
  height?: number
  padding?: number
}

function triggerDownload(dataUrl: string, fileName: string): void {
  const a = document.createElement('a')
  a.href = dataUrl
  a.download = fileName
  a.style.display = 'none'
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
}

function filterHiddenUI(node: HTMLElement): boolean {
  // Skip React Flow UI overlays (controls, minimap, attribution, panel, etc.)
  // so they don't appear in the exported image.
  if (!(node instanceof Element)) return true
  const skipClasses = [
    'react-flow__minimap',
    'react-flow__controls',
    'react-flow__attribution',
    'react-flow__panel',
  ]
  for (const c of skipClasses) {
    if (node.classList && node.classList.contains(c)) return false
  }
  return true
}

function findViewportEl(root: HTMLElement): HTMLElement | null {
  return root.querySelector('.react-flow__viewport') as HTMLElement | null
}

function findReactFlowEl(root: HTMLElement): HTMLElement | null {
  return (
    (root.classList.contains('react-flow') ? root : null) ||
    (root.querySelector('.react-flow') as HTMLElement | null)
  )
}

export async function exportDiagram(
  paneRoot: HTMLElement,
  nodes: RfNode[],
  opts: ExportOptions,
): Promise<void> {
  const rf = findReactFlowEl(paneRoot)
  if (!rf) throw new Error('React Flow container not found')
  const viewport = findViewportEl(rf)
  if (!viewport) throw new Error('React Flow viewport not found')

  const width = opts.width ?? 1920
  const height = opts.height ?? 1080
  const padding = opts.padding ?? 0.15
  // Fundo do tema atual (a imagem sai como a tela está).
  const themeBg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()
  const background = opts.backgroundColor ?? (themeBg ? `rgb(${themeBg})` : '#111318')

  // Compute a viewport transform that fits all nodes into the target size.
  const bounds = nodes.length > 0 ? getNodesBounds(nodes) : { x: 0, y: 0, width: 800, height: 600 }

  const vp = getViewportForBounds(bounds, width, height, 0.2, 2, padding)
  const transform = `translate(${vp.x}px, ${vp.y}px) scale(${vp.zoom})`

  // Temporarily apply the transform so the exporter captures the full content.
  const prevTransform = viewport.style.transform
  viewport.style.transform = transform

  // Also pin the rf element's size so the exporter uses our target dimensions.
  const prevWidth = rf.style.width
  const prevHeight = rf.style.height
  rf.style.width = width + 'px'
  rf.style.height = height + 'px'

  const restore = () => {
    viewport.style.transform = prevTransform
    rf.style.width = prevWidth
    rf.style.height = prevHeight
  }

  try {
    const fileBase = opts.fileName || 'sqldraw-diagram'

    if (opts.format === 'svg') {
      const dataUrl = await toSvg(rf, {
        width,
        height,
        backgroundColor: background,
        filter: filterHiddenUI,
        cacheBust: true,
      })
      triggerDownload(dataUrl, fileBase + '.svg')
      return
    }

    if (opts.format === 'png') {
      const dataUrl = await toPng(rf, {
        width,
        height,
        backgroundColor: background,
        pixelRatio: opts.pixelRatio ?? 2,
        filter: filterHiddenUI,
        cacheBust: true,
      })
      triggerDownload(dataUrl, fileBase + '.png')
      return
    }

    if (opts.format === 'jpeg') {
      const dataUrl = await toJpeg(rf, {
        width,
        height,
        backgroundColor: background,
        quality: 0.95,
        pixelRatio: opts.pixelRatio ?? 2,
        filter: filterHiddenUI,
        cacheBust: true,
      })
      triggerDownload(dataUrl, fileBase + '.jpg')
      return
    }

    if (opts.format === 'pdf') {
      // Render to PNG at high pixel ratio, then embed in a PDF page sized
      // to match the image aspect ratio.
      const pixelRatio = opts.pixelRatio ?? 2
      const dataUrl = await toPng(rf, {
        width,
        height,
        backgroundColor: background,
        pixelRatio,
        filter: filterHiddenUI,
        cacheBust: true,
      })
      const pdf = new jsPDF({
        orientation: width >= height ? 'landscape' : 'portrait',
        unit: 'pt',
        format: [width, height],
      })
      pdf.addImage(dataUrl, 'PNG', 0, 0, width, height, undefined, 'FAST')
      pdf.save(fileBase + '.pdf')
      return
    }

    throw new Error('Unsupported format: ' + opts.format)
  } finally {
    restore()
  }
}
