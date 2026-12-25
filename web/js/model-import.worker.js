// T-060: Module Web Worker for OBJ & IFC parsing (imports single source of truth from model-import.js).
import { parseReferenceModel } from './model-import.js';

self.onmessage = (e) => {
  const { id, payload } = e.data || {};
  try {
    const res = parseReferenceModel(payload || {});
    if (res.ok && res.positions instanceof Float32Array) {
      self.postMessage({ id, result: res }, [res.positions.buffer]);
    } else {
      self.postMessage({ id, result: res });
    }
  } catch (err) {
    self.postMessage({ id, result: { ok: false, error: err?.message || 'Could not read model file.' } });
  }
};
