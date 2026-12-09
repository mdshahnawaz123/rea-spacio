// Resolve the same vendored dependencies as the browser import map. No installation.
export async function resolve(specifier,context,nextResolve) {
  const files={three:'three.module.js','three-mesh-bvh':'three-mesh-bvh.module.js'};
  if(files[specifier]) return {url:new URL('../web/vendor/'+files[specifier],import.meta.url).href,shortCircuit:true};
  return nextResolve(specifier,context);
}
