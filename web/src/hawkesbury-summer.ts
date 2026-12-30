import type { Season } from './weather';

// Use the date only for Automatic. The player can choose Autumn even in July.
export function summerFoliage(month:number,season:Season) {
  return season==='date' && month>=6 && month<=9;
}

// The near tree models already use a green summer palette. On a hillside
// across the Strait the land itself draws the same leaves, even in mirrors.
// Retain the stand shares, crown noise, evergreen paint and autumn defaults.
const summer = new Map<string,string>();
const shades:Record<string,string>={
  lateGreen:'mix(vec3(0.032, 0.062, 0.041), vec3(0.064, 0.099, 0.062), v)',
  redC:'mix(vec3(0.022, 0.048, 0.040), vec3(0.046, 0.080, 0.060), v)',
  yelC:'mix(vec3(0.039, 0.066, 0.042), vec3(0.068, 0.102, 0.063), v)',
  brown:'vec3(0.047, 0.065, 0.043)',
  FAR_RED:'vec3(0.0380, 0.0671, 0.0495)',
  FAR_YELLOW:'vec3(0.0518, 0.0817, 0.0515)',
};

export function summerCanopy(source:string){
  const saved=summer.get(source);
  if(saved)return saved;
  const seen=new Set<string>();
  const variant=source.replace(/\bvec3 (lateGreen|redC|yelC|brown|FAR_RED|FAR_YELLOW) = [^;]+;/g,(_decl,key:string)=>{
    if(seen.has(key))throw Error('Duplicate canopy colour '+key);
    seen.add(key);
    return 'vec3 '+key+' = '+shades[key]+';';
  });
  if(seen.size!==Object.keys(shades).length)throw Error('Incomplete canopy palette');
  summer.set(source,variant);
  return variant;
}
