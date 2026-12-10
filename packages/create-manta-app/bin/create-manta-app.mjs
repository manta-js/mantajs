#!/usr/bin/env node
import { main } from '../src/cli.mjs';
main().catch(error=>{console.error(`\ncreate-manta-app: ${error.message}`);process.exitCode=1;});
