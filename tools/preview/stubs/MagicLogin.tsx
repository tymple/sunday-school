import * as React from "react"
export function SpecularButton({ children, lineColor, baseColor, thickness, intensity, shineSize, glow, idleIntensity, tintOpacity, radius, ...rest }: any) {
  return <button className="specular-button" {...rest}>{children}</button>
}
