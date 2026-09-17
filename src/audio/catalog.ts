export const tracks = [
  ['endless-moons', 'Endless Moons', 'tricksntraps', 'free-surrealdream-music-pack'],
  ['dreaming-of-leaves', 'Dreaming of Leaves', 'tricksntraps', 'free-surrealdream-music-pack'],
  ['mystical-fungi-cave', 'Mystical Fungi Cave', 'tricksntraps', 'free-surrealdream-music-pack'],
  ['frozen-ocean-trip', 'Frozen Ocean Trip', 'tricksntraps', 'free-surrealdream-music-pack'],
  ['conscious-swamp', 'Conscious Swamp', 'tricksntraps', 'free-surrealdream-music-pack'],
  ['strange-reality-warp', 'Strange Reality Warp', 'tricksntraps', 'free-surrealdream-music-pack'],
  ['lofi-hip-hop', 'Lofi Hip Hop', 'omfgdude', 'lofi-hip-hop'],
  ['lofi-again', 'Lofi Again', 'omfgdude', 'lofi-again'],
  ['chills', 'Chills', 'HoliznaCC0', 'chills'],
  ['searching', 'Searching', 'yd', 'searching'],
  ['8-bit-lofi', '8-bit Lofi', 'ThePixel', '8-bit-lofi'],
  ['lofi-loop', 'Lofi Hip Hop Loop', 'omfgdude', 'lofi-hip-hop-loop'],
].map(([id, title, artist, source]) => ({
  id: id!, title: title!, artist: artist!, url: `/music/${id}.mp3`,
  source: `https://opengameart.org/content/${source}`, license: 'CC0 1.0',
  licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
}));
