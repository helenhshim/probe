// The share card (Open Graph and Twitter), drawn with next/og: the orb and the tagline.
// Plain inline styles only: next/og supports a subset of CSS (flex, gradients, box-shadow).
import { ImageResponse } from "next/og";

/** The orb's colors. Each fades to its own clear version: next/og blends plain "transparent" through black. */
export const ORB_BACKGROUND =
  "radial-gradient(circle at 28% 30%, rgba(167,229,211,1) 0%, rgba(167,229,211,0) 58%), radial-gradient(circle at 74% 30%, rgba(200,184,224,1) 0%, rgba(200,184,224,0) 58%), radial-gradient(circle at 60% 78%, rgba(244,197,168,1) 0%, rgba(244,197,168,0) 60%), radial-gradient(circle at 22% 76%, rgba(168,200,232,1) 0%, rgba(168,200,232,0) 55%), #eeeae6";

/** The orb alone on a clear background, for the tab icon and the home-screen icon. */
export function orbIcon(px: number): ImageResponse {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div style={{ width: px * 0.94, height: px * 0.94, borderRadius: 9999, background: ORB_BACKGROUND }} />
      </div>
    ),
    { width: px, height: px },
  );
}

export const OG_SIZE = { width: 1200, height: 630 };
export const OG_ALT = "Probe: practice a behavioral answer out loud. A voice interviewer probes what your story leaves out, then scores it.";

export function shareCard(): ImageResponse {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          gap: 72,
          padding: "0 96px",
          background: "linear-gradient(135deg, #fafafa 0%, #f2eff8 100%)",
          color: "#0c0a09",
          fontFamily: "sans-serif",
        }}
      >
        <div
          style={{
            width: 300,
            height: 300,
            flexShrink: 0,
            borderRadius: 9999,
            background:
              ORB_BACKGROUND,
            boxShadow: "inset 0 -18px 40px rgba(255,255,255,0.55), inset 0 10px 30px rgba(255,255,255,0.6), 0 30px 60px rgba(124,111,176,0.18)",
          }}
        />
        <div style={{ display: "flex", flexDirection: "column", width: 636 }}>
          <div style={{ fontSize: 40, color: "#6b655f", marginBottom: 22 }}>Probe</div>
          <div style={{ fontSize: 60, lineHeight: 1.08, letterSpacing: -2, fontWeight: 300 }}>Practice a behavioral answer out loud.</div>
          <div style={{ fontSize: 28, lineHeight: 1.35, color: "#4e4e4e", marginTop: 24 }}>
            A voice interviewer probes what your story leaves out, then scores it.
          </div>
        </div>
      </div>
    ),
    OG_SIZE,
  );
}
