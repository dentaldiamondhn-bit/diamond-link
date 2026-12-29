import { createClient } from '@supabase/supabase-js';
import fs from 'node:fs';
const env = Object.fromEntries(fs.readFileSync('.env.local','utf8').split('\n').filter(l=>l.includes('=')&&!l.trim().startsWith('#')).map(l=>{const i=l.indexOf('=');return [l.slice(0,i).trim(), l.slice(i+1).trim().replace(/^["']|["']$/g,'')]}));
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
const {data:pays}=await sb.from('payments').select('id,fecha_pago,monto_pago,metodo_pago,tratamiento_completado_id').gte('fecha_pago','2026-12-01T06:00:00.000Z').lt('fecha_pago','2027-01-02T06:00:00.000Z');
const {data:splits,error}=await sb.from('doctor_fee_splits').select('*').in('payment_id',pays.map(p=>p.id));
console.log('err',error?.message,'splits',splits?.length);
for(const s of splits||[]) console.log(JSON.stringify({p:s.payment_id,doc:s.doctor_name,spec:s.specialist_amount_hnl,clinic:s.clinic_amount_hnl,st:s.payout_status,pct:s.fee_percentage,created:s.created_at}));
