import type { Address } from '@shared';
import { INDIAN_STATES } from '@shared';

export const emptyAddress = (): Address => ({ name: '', phone: '', line1: '', line2: '', landmark: '', city: '', state: 'Punjab', pincode: '', country: 'IN' });

export function AddressForm({ value, onChange, errors = {}, idPrefix = 'addr' }: { value: Address; onChange: (a: Address) => void; errors?: Partial<Record<keyof Address, string>>; idPrefix?: string }) {
  const f = (k: keyof Address, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}, span = 'sm:col-span-1') => (
    <div className={span}>
      <label className="label" htmlFor={`${idPrefix}-${k}`}>{label}</label>
      <input id={`${idPrefix}-${k}`} className="field" value={(value[k] as string) ?? ''} onChange={(e) => onChange({ ...value, [k]: e.target.value })} aria-invalid={Boolean(errors[k])} {...props} />
      {errors[k] && <p className="mt-1 text-[12px] text-sale">{errors[k]}</p>}
    </div>
  );
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {f('name', 'Full name', { autoComplete: 'name', maxLength: 80 })}
      {f('phone', 'Mobile number', { autoComplete: 'tel', inputMode: 'tel', maxLength: 14, placeholder: '10-digit mobile' })}
      {f('line1', 'Flat, house no., building, street', { autoComplete: 'address-line1', maxLength: 160 }, 'sm:col-span-2')}
      {f('line2', 'Area, locality (optional)', { autoComplete: 'address-line2', maxLength: 160 }, 'sm:col-span-2')}
      {f('landmark', 'Landmark (optional)', { maxLength: 120 })}
      {f('pincode', 'PIN code', { autoComplete: 'postal-code', inputMode: 'numeric', maxLength: 6 })}
      {f('city', 'City / town', { autoComplete: 'address-level2', maxLength: 60 })}
      <div>
        <label className="label" htmlFor={`${idPrefix}-state`}>State</label>
        <select id={`${idPrefix}-state`} className="field" value={value.state} onChange={(e) => onChange({ ...value, state: e.target.value })} autoComplete="address-level1">
          {INDIAN_STATES.map((s) => <option key={s}>{s}</option>)}
        </select>
      </div>
    </div>
  );
}

export function validateAddress(a: Address) {
  const e: Partial<Record<keyof Address, string>> = {};
  if (a.name.trim().length < 2) e.name = 'Please enter the recipient name.';
  if (!/^(\+91[\s-]?)?[6-9]\d{9}$/.test(a.phone.trim())) e.phone = 'Enter a valid 10-digit Indian mobile number.';
  if (a.line1.trim().length < 3) e.line1 = 'Please enter the address.';
  if (a.city.trim().length < 2) e.city = 'Please enter the city.';
  if (!/^[1-9][0-9]{5}$/.test(a.pincode.trim())) e.pincode = 'Enter a valid 6-digit PIN code.';
  return e;
}

export const formatAddress = (a: Address) => [a.line1, a.line2, a.landmark, `${a.city}, ${a.state} ${a.pincode}`].filter(Boolean).join(', ');
