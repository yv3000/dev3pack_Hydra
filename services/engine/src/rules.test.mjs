import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluate} from './rules.mjs';
const base = {outflow:'0',balance:'100',dailyLimit:'100'};
for (const [id, input, severity] of [
 ['R1',{authorityChanged:true},'CRITICAL'],
 ['R2',{approval:{amount:'18446744073709551615',balance:'100'}},'CRITICAL'],
 ['R2',{approval:{amount:'10',balance:'100'}},'HIGH'],
 ['R3',{assigned:true},'CRITICAL'], ['R4',{closeRentElsewhere:true},'HIGH'],
 ['R5',{outflow:'31'},'HIGH'], ['R5',{dailyLimit:'1',outflow:'2'},'HIGH'],
 ['R6',{debitedAccounts:3},'HIGH'], ['R7',{unknownProgram:true},'MEDIUM'],
 ['R8',{reported:true},'CRITICAL'], ['R9',{foreignNonce:true},'HIGH'],
 ['R10',{freeReward:true,outflow:'1'},'HIGH'],
 ['R11',{lookalike:true},'HIGH']
]) test(id+' '+JSON.stringify(input),()=>assert.equal(evaluate({...base,...input}).hits.find(h=>h.id===id)?.severity,severity));
test('exact threshold',()=>assert.equal(evaluate({...base,outflow:'30'}).level,'NO_MATCH'));
test('invalid amount',()=>assert.throws(()=>evaluate({...base,balance:'-1'})));
test('overflow',()=>assert.throws(()=>evaluate({...base,balance:'18446744073709551616'})));
