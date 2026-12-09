import fs from 'node:fs';
import {inspectIFC} from '../web/js/ifc-validate.js';
const files=process.argv.slice(2);
if(!files.length){console.error('Usage: node --experimental-default-type=module tools/validate-ifc.mjs file.ifc [...]');process.exitCode=2;}
for(const file of files)try{const {valid,counts,errors}=inspectIFC(fs.readFileSync(file,'utf8'));console.log(JSON.stringify({file,check:'REA IFC facade subset (not full EXPRESS/MVD validation)',valid,counts,errors}));if(!valid)process.exitCode=1;}catch(error){console.error(JSON.stringify({file,valid:false,error:error.message}));process.exitCode=1;}
