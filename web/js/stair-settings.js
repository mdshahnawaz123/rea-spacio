export const STAIR_DEFAULTS=Object.freeze({width:1.2,landing:1.2,going:.28,maxRiser:.18});
export function stairSettings(core) {
  const settings={...STAIR_DEFAULTS,...core.stairSettings};
  for(const [key,lo,hi] of [['width',.9,2.4],['landing',.9,3],['going',.22,.4],['maxRiser',.12,.22]])
    if(!Number.isFinite(settings[key])||settings[key]<lo||settings[key]>hi)throw new Error(`Stair ${key} must be ${lo}–${hi} m.`);
  return settings;
}

export function stairOrientation(core) {
  const direction=core.stairDirection??'forward',angles={forward:0,reverse:Math.PI,across:Math.PI/2,acrossReverse:-Math.PI/2};
  if(!Object.hasOwn(angles,direction))throw new Error('Choose a supported stair direction.');
  return {angle:core.angle+angles[direction],width:direction.startsWith('across')?core.depth:core.width,depth:direction.startsWith('across')?core.width:core.depth};
}
