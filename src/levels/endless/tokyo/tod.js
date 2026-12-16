// =====================================================================================
//  Time of day. Level 6 is a BRIGHT OVERCAST AFTERNOON (the brief: the game's first real daylight
//  level). The art modules were first built for night neon; everything that glows reads its daytime
//  strength from here, so the night look survives as `?night=1` for comparison.
//   - emK:   the rm-material emissive (lamp heads, lit shop ceilings, crown rings) — mostly off by day
//   - signK: how much a sign face glows on top of its printed colour (lightboxes by day ≈ print)
//   - glows: billboard glow sprites (lamps, halos) — only the ones flagged day:true (aviation strobes)
// =====================================================================================
// REDLINE: the endless Tokyo room is always the night-neon build.
export const DAY = { on: false, emK: { value: 1 }, signK: { value: 1 }, facadeNight: 1, groundK: 1 };
