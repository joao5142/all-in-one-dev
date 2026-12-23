import { useMemo } from 'react'
import { encode } from 'uqr'

/** QR code em SVG, sempre preto no branco: a câmera precisa do contraste em qualquer tema. */
export function QrCode({ value, label }: { value: string; label: string }) {
  const { size, path } = useMemo(() => {
    const { data } = encode(value, { ecc: 'L', border: 2 })
    const d = data.flatMap((row, y) => row.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : ''))).join('')
    return { size: data.length, path: d }
  }, [value])
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
      className="block h-64 w-64 flex-none rounded-xl bg-white"
    >
      <path fill="#111318" d={path} />
    </svg>
  )
}
