// Everything the configurator asks, and how answers map to the 3D model.
// No prices, ratings, availability or delivery dates live here: none are confirmed.
export const ENVS = {
  earth: { name: 'Catalyst Earth', label: 'Earth', short: 'Terrestrial pod', line: 'A containerized data center for industrial sites, campuses and remote places.', status: 'Open for non-binding preorder requests', claim: 'target', cta: 'Configure and preorder', submit: 'Submit preorder request', img: 'earth-studio' },
  ocean: { name: 'Catalyst Ocean', label: 'Underwater', short: 'Subsea pod', line: 'A sealed, recoverable vessel for computing on the seabed.', status: 'Research and development program', claim: 'research', cta: 'Register preorder interest', submit: 'Register preorder interest', img: 'ocean-studio' },
  space: { name: 'Catalyst Space', label: 'Space', short: 'Orbital platform', line: 'Modular payloads that process data before it is sent to Earth.', status: 'Research and development program', claim: 'research', cta: 'Register preorder interest', submit: 'Register preorder interest', img: 'space-studio' },
};
export const APPS = [
  ['ai', 'Artificial intelligence', 'Inference, fine-tuning and model serving'], ['gpu', 'GPU computing', 'Rendering, simulation, accelerated analytics'], ['hpc', 'High-performance computing', 'Tightly coupled parallel work'], ['cloud', 'Private cloud', 'Your own virtual machines and containers'], ['storage', 'Data storage', 'Capture, archive and replication'],
  ['telecom', 'Telecommunications', 'Network functions near subscribers'], ['science', 'Scientific research', 'Instruments, field stations, laboratories'], ['industry', 'Industrial automation', 'Machine vision, robotics, control'], ['remote', 'Remote infrastructure', 'Sites with weak power or connectivity'], ['custom', 'Custom requirements', 'Something else: describe it at the end'],
];
// Starting answers per application and environment. They only pre-fill requirement questions that the
// "Help me decide" rules already map to a workload. Capacity, power and quantity are never preset.
const PRESET_SRC = {
  ai: { earth: { gpu: 'dense', cooling: 'immersion' } },
  gpu: { earth: { gpu: 'dense', cooling: 'immersion' } },
  cloud: { earth: { gpu: 'none' } },
  storage: { earth: { gpu: 'none', storage: 'heavy', cooling: 'air' }, ocean: { storage: 'heavy' } },
  industry: { earth: { gpu: 'some' } },
  remote: { earth: { storage: 'heavy', net: ['cellular', 'satellite'], ops: 'managed' }, ocean: { storage: 'heavy' } },
};
const ADV = ['advise', 'Let engineering advise', 'We add it to your list of open questions'];
const q = (id, title, type, options, help, ask, extra = {}) => ({ id, title, type, options, help, ask, ...extra });
export const QUESTIONS = {
  earth: [
    q('size', 'Container size', 'choice', [['20', '20-foot high-cube', '6.058 m long. Easier access and lifting'], ['40', '40-foot high-cube', '12.192 m long. More room per module']], { text: 'Both container bodies use ISO high-cube envelopes, so standard trucks, ships and cranes can handle them. Roof coolers and mast are intended to travel separately. The choice is mostly about access and how much equipment one location needs.', rules: [['The road, gate or crane is a constraint', '20'], ['I want fewer, larger modules', '40']] }, null, { two: 1, def: '20' }),
    q('count', 'Number of modules', 'number', [1, 8], { text: 'Start with what you need first. Modules are designed to share power, cooling and network connections, so a site can grow. For more than eight, choose eight and describe the full site at the end.', rules: [['One location, first deployment', 1], ['I need to keep running if one module is down', 2]] }, null, { def: 1, unit: ['module', 'modules'] }),
    q('capacity', 'Total IT load for all modules', 'choice', [['50', 'Under 50 kW'], ['150', '50 to 150 kW'], ['500', '150 to 500 kW'], ['500+', 'Over 500 kW'], ADV], { text: 'Capacity is measured by the electrical power your computing equipment draws. This is what you need in total, not a rating for one module. We size modules against it.', rules: [['A few servers or one air-cooled GPU rack', '50'], ['One liquid-cooled GPU rack', '150'], ['Several dense GPU racks', '500'], ['I only know the workload, not the power', 'advise']] }, 'Confirm IT load and the number of modules needed to carry it.', { two: 1, short: 'IT load', note: 'Electrical power drawn by servers and storage only. Cooling and power conversion come on top.' }),
    q('gpu', 'GPU requirements', 'choice', [['none', 'No GPUs', 'CPU and storage work'], ['some', 'Mixed CPU and GPU', 'Inference, vision, analytics'], ['dense', 'Mostly GPU', 'Training, rendering, simulation'], ADV], { text: 'GPUs carry AI and graphics work but concentrate heat, which drives the cooling design.', rules: [['Running existing AI models on live data', 'some'], ['Training or fine-tuning models', 'dense'], ['Databases, web services, archives', 'none']] }, 'Select accelerator type, quantity and interconnect.'),
    q('storage', 'Storage requirements', 'choice', [['light', 'Working storage', 'Data mostly lives elsewhere'], ['balanced', 'Balanced', 'Local copies of active data'], ['heavy', 'Storage-led', 'Keep large volumes on site'], ADV], { text: 'If the network link can fail or is slow, plan for more local storage: the pod must hold data until it can be sent.', rules: [['The site can lose its connection for days', 'heavy'], ['We keep a copy of current projects on site', 'balanced'], ['Everything syncs to a central system', 'light']] }, 'Confirm usable capacity, retention period and replication target.'),
    q('power', 'Power the site can give this project', 'choice', [['p50', 'Under 50 kW'], ['p150', '50 to 150 kW'], ['p500', '150 to 500 kW'], ['p1000', '500 kW to 1 MW'], ['p1000+', 'Over 1 MW'], ['none', 'No grid supply'], ADV], { text: 'Your electrical contractor or facility manager can work this out from the site supply agreement and what the site already uses. Cooling and power conversion need some of it, so supply must exceed computing load.', rules: [['Off-grid or generator only', 'none'], ['I need to ask our facility team', 'advise']] }, 'Confirm supply voltage, phases, spare capacity and utility lead time.', { two: 1, short: 'Site power', note: 'Electrical capacity available to this project, before cooling. The bands match the IT load question so you can compare them.' }),
    q('cooling', 'Cooling preference', 'choice', [['immersion', 'Liquid immersion', 'Servers sit in tanks of non-conductive fluid'], ['hybrid', 'Immersion and air', 'Tanks for GPUs, air for the rest'], ['air', 'Air-cooled racks', 'Standard racks, lower density'], ADV], { text: 'Immersion carries heat away in liquid, which suits dense GPUs. Air-cooled racks accept standard servers without modification.', rules: [['Mostly GPU hardware', 'immersion'], ['I must reuse servers I already own', 'air'], ['A mix of both', 'hybrid']] }, 'Choose the cooling approach against hardware density and local climate.'),
    q('redundancy', 'Redundancy', 'choice', [['n', 'Single path', 'Lowest complexity. Maintenance needs downtime'], ['n1', 'One spare (N+1)', 'One cooling or power unit can fail or be serviced'], ['2n', 'Duplicate paths (2N)', 'Two independent power and cooling paths'], ADV], { text: 'Ask what an hour of downtime costs. If work can wait, a single path is simpler. If people or production depend on it, plan spares.', rules: [['Work can pause for maintenance', 'n'], ['Production depends on it', 'n1'], ['Safety or public services depend on it', '2n']] }, 'Agree the availability requirement and failure cases to design for.'),
    q('renewables', 'Renewable energy', 'choice', [['no', 'Not planned'], ['existing', 'Connect to existing generation'], ['solar', 'Add on-site solar'], ADV], { text: 'On-site solar offsets part of the load. A continuous load normally still needs grid, storage or generation behind it.', rules: [['We already have solar or wind', 'existing'], ['We have open land or roof area', 'solar']] }, 'Assess on-site generation, area and grid interconnection.', { two: 1, def: 'no' }),
    q('battery', 'Battery storage', 'choice', [['bridge', 'Ride-through only', 'Covers a switch to generator or a safe shutdown'], ['extended', 'Extended battery cabinet', 'Hours of support or energy shifting'], ADV], { text: 'Ride-through keeps equipment on while another source starts. An extended cabinet supports longer outages or makes better use of renewable energy.', rules: [['We have a backup generator', 'bridge'], ['Outages are long or we use solar', 'extended']] }, 'Size battery duration against load and outage history.'),
    q('net', 'Connectivity', 'multi', [['fiber', 'Fiber'], ['cellular', 'Cellular or private 5G'], ['satellite', 'Satellite'], ['microwave', 'Microwave link']], { text: 'Pick every link the site has or could have. Two different types make it less likely that one fault isolates the site.', rules: [['City or industrial park', ['fiber', 'cellular']], ['Remote site', ['cellular', 'satellite']]] }, 'Survey available carriers and routes to the site.', { two: 1, def: ['fiber'] }),
    q('ops', 'Monitoring and maintenance', 'choice', [['self', 'Our team operates it', 'We provide documentation and training'], ['remote', 'Remote monitoring', 'Our operations support, your hands on site'], ['managed', 'Fully managed', 'Monitoring and scheduled site visits'], ADV], { text: 'Think about who can reach the site within a day. If nobody can, choose more support.', rules: [['We have data center staff', 'self'], ['We have technicians, not data center staff', 'remote'], ['Nobody is on site', 'managed']] }, 'Define the operating model, response expectations and spares.'),
  ],
  ocean: [
    q('count', 'Number of vessels', 'number', [1, 6], { text: 'Research deployments usually start with one recoverable vessel. More can share a subsea manifold.', rules: [['Trial or research', 1], ['An operating cluster', 3]] }, null, { def: 1, unit: ['vessel', 'vessels'] }),
    q('depth', 'Expected water depth', 'choice', [['shallow', 'Under 50 m', 'Diver access may be possible'], ['mid', '50 to 200 m', 'Remotely operated vehicles'], ['deep', 'More than 200 m', 'Needs a separate pressure-hull study'], ADV], { text: 'Depth sets the pressure the hull must resist: roughly one additional atmosphere for every 10 m. Nautical charts give a first estimate.', rules: [['Harbor or nearshore', 'shallow'], ['Continental shelf', 'mid'], ['No survey yet', 'advise']] }, 'Survey bathymetry and set the hull design pressure.'),
    q('seabed', 'Seabed', 'choice', [['sand', 'Sand or gravel'], ['mud', 'Soft mud'], ['rock', 'Rock'], ADV], { text: 'The support frame spreads the vessel’s weight. Soft mud needs larger feet, rock needs leveling.', rules: [['No geotechnical survey yet', 'advise']] }, 'Commission a geotechnical survey for frame and foot design.', { two: 1 }),
    q('capacity', 'Total IT load for all vessels', 'choice', [['50', 'Under 50 kW'], ['150', '50 to 150 kW'], ['500', 'Over 150 kW'], ADV], { text: 'This is the power your equipment draws. It sets the heat the seawater exchangers must reject.', rules: [['Sensor processing and storage', '50'], ['I only know the workload', 'advise']] }, 'Confirm IT load and heat rejection to seawater.', { two: 1, short: 'IT load', note: 'Electrical power drawn by servers and storage only.' }),
    q('storage', 'Data handling', 'choice', [['light', 'Process and send', 'Keep results, not raw data'], ['heavy', 'Store on the seabed', 'Hold data until collection or upload'], ADV], { text: 'Because nobody can open the vessel at depth, stored data should also be replicated elsewhere.', rules: [['A fiber link is available', 'light'], ['The link is slow or intermittent', 'heavy']] }, 'Define data volumes, replication and recovery of failed drives.'),
    q('power', 'Power source', 'choice', [['shore', 'Shore cable'], ['platform', 'Offshore platform or wind farm'], ['buoy', 'Surface buoy or ship'], ADV], { text: 'The vessel needs a continuous supply through a wet-mate or dry-mate connector. Distance drives cable voltage.', rules: [['Within a few kilometers of land', 'shore'], ['Next to energy infrastructure', 'platform']] }, 'Select supply voltage, cable route and connector type.', { two: 1 }),
    q('net', 'Connectivity', 'multi', [['fiber', 'Subsea fiber'], ['buoy', 'Surface buoy with satellite'], ['acoustic', 'Acoustic telemetry']], { text: 'Fiber carries data. Acoustic links are slow and suit status and commands only.', rules: [['Permanent site near shore', ['fiber']], ['Research site offshore', ['buoy', 'acoustic']]] }, 'Identify landing point or surface relay.', { two: 1, def: ['fiber'] }),
    q('recovery', 'Recovery interval', 'choice', [['annual', 'About once a year'], ['multi', 'Every few years'], ['end', 'Only at end of mission'], ADV], { text: 'The vessel is designed around being lifted, serviced ashore and returned. Longer intervals need more spare hardware sealed inside.', rules: [['First deployment', 'annual'], ['Hard-to-reach site', 'multi']] }, 'Plan the recovery ship, weather windows and spare hardware.', { two: 1 }),
    q('monitoring', 'Environmental monitoring', 'choice', [['basic', 'Vessel health only'], ['full', 'Vessel and surrounding water', 'Temperature, turbidity, currents, imaging'], ADV], { text: 'Permits often ask for measurements before, during and after deployment.', rules: [['Marine permit required', 'full'], ['Test tank or private basin', 'basic']] }, 'Agree baseline environmental measurements with the permitting authority.'),
  ],
  space: [
    q('count', 'Computing payloads', 'number', [1, 6], { text: 'Payload modules dock in line and share a service bus, power and thermal loop.', rules: [['Technology demonstration', 1], ['Multi-tenant platform', 4]] }, null, { def: 2, unit: ['payload', 'payloads'] }),
    q('orbit', 'Orbit', 'choice', [['leo', 'Low Earth orbit', 'Close to observation satellites'], ['sso', 'Sun-synchronous orbit', 'Consistent light for imaging and solar power'], ['geo', 'Geostationary orbit', 'Constant view of one region'], ['lunar', 'Lunar or beyond', 'Long-term research'], ADV], { text: 'Orbit sets radiation, eclipse time, link delay and disposal rules.', rules: [['Earth observation', 'sso'], ['Not decided', 'advise']] }, 'Select orbit and derive radiation, eclipse and disposal requirements.'),
    q('workload', 'Where the data comes from', 'choice', [['hosted', 'Sensors on this platform'], ['relay', 'Other satellites over a link'], ['uplink', 'Sent up from the ground'], ADV], { text: 'Processing in orbit helps most when raw data is created there and only results need to come down.', rules: [['Imaging or radar instruments', 'hosted'], ['Data from a constellation', 'relay']] }, 'Define data sources, volumes and acceptable delay.'),
    q('life', 'Mission length', 'choice', [['1', 'Up to 1 year'], ['3', '1 to 3 years'], ['5', 'More than 3 years'], ADV], { text: 'Longer missions need more shielding, spare capacity and propellant.', rules: [['Demonstration', '1'], ['Not decided', 'advise']] }, 'Set design life, end-of-life disposal and debris compliance.', { two: 1 }),
    q('power', 'Power budget', 'choice', [['small', 'Single array pair', 'For a demonstration mission'], ['large', 'Extended arrays', 'For continuous computing. More heat to radiate'], ADV], { text: 'Everything the platform consumes must be collected by its arrays and then radiated away as heat.', rules: [['Demonstration mission', 'small'], ['Continuous GPU work', 'large']] }, 'Close the power budget across sunlight and eclipse.', { two: 1 }),
    q('shield', 'Radiation approach', 'choice', [['standard', 'Fault-tolerant software', 'Commercial parts, detect and correct errors'], ['layered', 'Layered shielding', 'Shielding and error correction together'], ['heavy', 'Additional shielding', 'For harsher orbits. Adds launch mass'], ADV], { text: 'Radiation flips bits and ages electronics. Shielding adds mass, and software correction costs computing time. Real missions combine them.', rules: [['Low orbit, short mission', 'standard'], ['Low orbit, long mission', 'layered'], ['Geostationary or lunar', 'heavy']] }, 'Model total dose and single-event effects for the chosen parts.'),
    q('net', 'Communications', 'multi', [['optical', 'Optical link'], ['radio', 'Radio link'], ['inter', 'Links to other satellites']], { text: 'Optical links are designed to carry more data but need clear sky and precise pointing. Radio is the usual path for command and backup.', rules: [['Send results daily', ['radio']], ['Move large volumes', ['optical', 'radio']]] }, 'Plan ground stations, spectrum licensing and pointing.', { two: 1, def: ['optical', 'radio'] }),
    q('eo', 'Hosted Earth-observation sensor', 'choice', [['yes', 'Yes'], ['no', 'No'], ADV], { text: 'A hosted sensor shares the platform’s power, pointing and processing.', rules: [['Our mission is imaging', 'yes'], ['Compute only', 'no']] }, 'Define pointing, vibration and field-of-view needs of the sensor.', { two: 1 }),
  ],
};
const timeline = q('when', 'When would you like to deploy?', 'choice', [['12', 'Within 12 months'], ['24', 'In 1 to 2 years'], ['24+', 'More than 2 years away'], ['explore', 'Exploring, no date yet']], null, null, { two: 1, req: 1, note: 'Your preference helps us plan. It is not a delivery commitment.' });
const country = (title, hint) => q('country', title, 'country', null, null, null, { req: 1, hint });
const text = (id, title, hint, req) => q(id, title, 'text', null, null, null, { hint, req });
export const DEPLOY = {
  earth: [country('Country'), text('region', 'Region, city or site', 'A general location is enough at this stage'),
    q('ready', 'Site readiness', 'choice', [['ready', 'Prepared pad and utilities'], ['partial', 'Site chosen, work needed'], ['search', 'Still looking for a site']], null, null, { req: 1 }),
    q('infra', 'What is already there?', 'multi', [['power', 'Power supply'], ['net', 'Network connection'], ['road', 'Truck and crane access'], ['pad', 'Level foundation'], ['sec', 'Fencing or security'], ['none', 'None of these yet']], null, null, { two: 1 }), timeline,
    q('install', 'Installation', 'choice', [['full', 'Placement, connection and commissioning'], ['comm', 'Commissioning only', 'Your contractors place and connect it'], ['tbd', 'To be discussed']], null, null, { def: 'tbd' }),
    q('grow', 'Expansion plans', 'choice', [['none', 'This deployment only'], ['same', 'More modules at this site'], ['sites', 'More sites'], ['tbd', 'Not decided']], null, null, { two: 1, def: 'tbd' })],
  ocean: [country('Nearest coastal country'), text('region', 'Sea area or nearest port', 'A general location is enough at this stage'),
    q('ready', 'Permits and survey', 'choice', [['ready', 'Permitted test site or basin'], ['partial', 'Area chosen, no permit yet'], ['search', 'Concept stage']], null, null, { req: 1 }),
    q('infra', 'What is already there?', 'multi', [['port', 'Port with lifting capacity'], ['power', 'Shore power'], ['net', 'Cable landing or fiber'], ['vessel', 'Ship or ROV'], ['none', 'None of these yet']], null, null, { two: 1 }), timeline,
    q('install', 'Marine operations', 'choice', [['full', 'We need the full operation planned'], ['own', 'We have a marine contractor'], ['tbd', 'To be discussed']], null, null, { def: 'tbd' }),
    q('grow', 'Expansion plans', 'choice', [['none', 'One research deployment'], ['same', 'A cluster at this site'], ['sites', 'More sites'], ['tbd', 'Not decided']], null, null, { two: 1, def: 'tbd' })],
  space: [country('Country of your organization', 'Launch licensing and export rules depend on it'), text('region', 'Region of interest on Earth', 'For example: Arctic shipping lanes, global coverage'),
    q('ready', 'Mission readiness', 'choice', [['ready', 'Funded mission'], ['partial', 'Defined mission, no funding yet'], ['search', 'Concept stage']], null, null, { req: 1 }),
    q('infra', 'What do you already have?', 'multi', [['launch', 'Launch arrangement'], ['ground', 'Ground stations'], ['spectrum', 'Spectrum license'], ['payload', 'Sensor or payload'], ['none', 'None of these yet']], null, null, { two: 1 }), timeline,
    q('install', 'Integration', 'choice', [['full', 'Complete mission integration'], ['host', 'Host our payload on your platform'], ['tbd', 'To be discussed']], null, null, { def: 'tbd' }),
    q('grow', 'Expansion plans', 'choice', [['none', 'Single mission'], ['same', 'Add payloads in orbit'], ['sites', 'Several platforms'], ['tbd', 'Not decided']], null, null, { two: 1, def: 'tbd' })],
};
// Step 3 sections: titled groups, in the same order as QUESTIONS.
export const GROUPS = {
  earth: [['Size', ['size', 'count']], ['Computing', ['capacity', 'gpu', 'storage']], ['Power and cooling', ['power', 'cooling', 'redundancy', 'renewables', 'battery']], ['Network and operations', ['net', 'ops']]],
  ocean: [['Vessel and site', ['count', 'depth', 'seabed']], ['Computing, power and operations', ['capacity', 'storage', 'power', 'net', 'recovery', 'monitoring']]],
  space: [['Mission', ['count', 'orbit', 'workload', 'life']], ['Platform', ['power', 'shield', 'net', 'eo']]],
};
// What follows a request. Shared by step 6 and the confirmation page.
export const NEXT_STEPS = {
  earth: [['Engineering review', 'An engineer reads your configuration and the open questions below.'], ['Working session', 'You settle workload, site and power together.'], ['Written quotation', 'Specifications, price and schedule, with nothing binding until you accept.']],
  research: [['Program review', 'Your use case is compared with current research priorities.'], ['Technical conversation', 'We contact you if your case fits a study or trial.'], ['Research updates', 'You hear from us when the program reaches a milestone.']],
};
const defaults = list => Object.fromEntries(list.map(x => [x.id, x.def ?? (x.type === 'multi' ? [] : x.type === 'choice' && x.options.includes(ADV) ? 'advise' : '')]));
export const defaultsFor = (env, dep) => defaults((dep ? DEPLOY : QUESTIONS)[env]);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const okValue = (x, v) => (x.type === 'number' ? Number.isInteger(v) && v >= x.options[0] && v <= x.options[1] : x.type === 'multi' ? Array.isArray(v) && v.every(k => x.options.some(o => o[0] === k)) : x.type === 'choice' ? v === '' || x.options.some(o => o[0] === v) : typeof v === 'string');
// Only keep preset values that exist as options of that environment's questions.
export const PRESETS = Object.fromEntries(Object.entries(PRESET_SRC).map(([app, by]) => [app, Object.fromEntries(Object.entries(by).map(([env, c]) => [env, Object.fromEntries(Object.entries(c).filter(([id, v]) => { const x = QUESTIONS[env]?.find(k => k.id === id); return x && !['capacity', 'power', 'count'].includes(id) && okValue(x, v); }))]))]));
export const freshState = () => ({ step: 0, max: 0, env: '', app: '', cfg: Object.fromEntries(Object.keys(QUESTIONS).map(k => [k, defaults(QUESTIONS[k])])), dep: Object.fromEntries(Object.keys(DEPLOY).map(k => [k, defaults(DEPLOY[k])])), who: { name: '', company: '', email: '', phone: '', about: '' }, rfq: true, order: null, touched: { earth: {}, ocean: {}, space: {} }, pre: {}, maxBy: {}, ret: null });
// Repair a state read from storage: add fields older versions lack and drop answers that are no longer options.
export function heal(s) {
  const f = freshState(); for (const k of ['touched', 'pre', 'maxBy']) if (!s[k] || typeof s[k] !== 'object') s[k] = f[k]; if (s.ret === undefined) s.ret = null;
  for (const e of Object.keys(QUESTIONS)) { s.touched[e] ||= {}; for (const [g, list] of [['cfg', QUESTIONS[e]], ['dep', DEPLOY[e]]]) { s[g] ||= {}; s[g][e] = { ...f[g][e], ...(s[g][e] || {}) }; for (const x of list) if (!okValue(x, s[g][e][x.id])) s[g][e][x.id] = f[g][e][x.id]; } }
  if (!ENVS[s.env]) s.env = ''; if (!APPS.some(a => a[0] === s.app)) s.app = ''; return s;
}
// Apply the application's starting answers to questions the visitor has not answered. Returns the ids it set.
export function applyPreset(s, env = s.env) {
  if (!env) return []; const c = s.cfg[env], d = defaultsFor(env), t = (s.touched[env] ||= {}), old = s.pre[env] || {}, now = PRESETS[s.app]?.[env] || {}, set = {};
  for (const [id, v] of Object.entries(old)) if (!t[id] && same(c[id], v)) c[id] = structuredClone(d[id]); // undo the previous starting point where it was left alone
  for (const [id, v] of Object.entries(now)) if (!t[id] && same(c[id], d[id])) { c[id] = structuredClone(v); set[id] = structuredClone(v); }
  s.pre[env] = set; return Object.keys(set);
}
// Where an answer came from: 'advise' (left to engineering), 'start' (a preset or default the visitor never confirmed) or 'you'.
export function source(s, x, env = s.env) {
  const v = s.cfg[env][x.id]; if (v === 'advise' || (x.type === 'multi' && !v.length)) return 'advise';
  if (s.touched?.[env]?.[x.id]) return 'you'; const p = s.pre?.[env]?.[x.id];
  return (p !== undefined && same(p, v)) || same(v, defaultsFor(env)[x.id]) ? 'start' : 'you';
}
export const advised = (s, env = s.env) => QUESTIONS[env].filter(x => source(s, x, env) === 'advise');

export const show = (qq, v) => {
  if (qq.type === 'number') return String(v); if (qq.type === 'multi') return v?.length ? v.map(x => qq.options.find(o => o[0] === x)?.[1]).join(', ') : 'Not specified';
  if (qq.type === 'choice') return qq.options.find(o => o[0] === v)?.[1] || 'Not specified'; return v || 'Not specified';
};
export const quantity = (e, n) => n + (e === 'space' ? (n > 1 ? ' payload modules' : ' payload module') : e === 'ocean' ? (n > 1 ? ' vessels' : ' vessel') : n > 1 ? ' modules' : ' module');
// Options for the 3D model. Only visual: no performance is implied.
export function modelOptions(s) {
  const e = s.env || 'earth', c = s.cfg[e];
  if (e === 'earth') { const cool = c.cooling === 'advise' ? 'hybrid' : c.cooling; return { size: +c.size, count: c.count, cooling: cool, focus: c.storage === 'heavy' || c.gpu === 'none' ? 'storage' : cool === 'hybrid' || c.gpu === 'some' || c.gpu === 'advise' ? 'balanced' : 'gpu', redundancy: c.redundancy === '2n' ? 2 : c.redundancy === 'n1' ? 1 : 0, comms: [...new Set(c.net.map(x => (x === 'microwave' ? 'cellular' : x)))], renewables: c.renewables === 'solar', battery: c.battery === 'extended' }; }
  if (e === 'ocean') return { count: c.count, monitoring: c.monitoring !== 'basic', length: c.capacity === '500' ? 9.2 : 7.2, rov: c.depth === 'mid' || c.depth === 'deep', feet: c.seabed === 'mud' ? 1.5 : 1 };
  return { count: c.count, wings: c.power === 'large' ? 4 : 2, radiators: c.power === 'small' ? 1 : 2, shield: c.shield, optical: c.net.includes('optical'), radio: c.net.includes('radio'), earthObs: c.eo !== 'no' };
}
// Which questions the model reads, and one fixed sentence per visible change.
const DRAWN = { earth: ['size', 'count', 'gpu', 'storage', 'cooling', 'redundancy', 'net', 'renewables', 'battery'], ocean: ['count', 'capacity', 'depth', 'seabed', 'monitoring'], space: ['count', 'power', 'shield', 'net', 'eo'] };
const INSIDE = ['cooling', 'focus'];
const SAID = {
  earth: { size: (a, b) => `Module length changed to ${b}-foot.`, count: (a, b) => (b > 1 ? `Now showing ${b} modules side by side.` : 'Now showing one module.'), cooling: (a, b) => `Interior now shows ${{ immersion: 'immersion tanks', hybrid: 'tanks and air-cooled racks', air: 'air-cooled racks' }[b]}.`, focus: (a, b) => `Interior layout changed to ${{ gpu: 'mostly compute', balanced: 'compute and storage', storage: 'mostly storage' }[b]}.`, redundancy: (a, b) => (b > a ? (b === 2 ? 'Two extra roof coolers shown per module.' : 'One extra roof cooler shown per module.') : b ? 'One extra roof cooler shown per module.' : 'Extra roof coolers removed.'), comms: (a, b) => (b.length ? 'Roof and wall links updated.' : 'Roof and wall links removed.'), renewables: (a, b) => (b ? 'Solar tables added beside the pod.' : 'Solar tables removed.'), battery: (a, b) => (b ? 'Battery cabinet added beside the pod.' : 'Battery cabinet removed.') },
  ocean: { count: (a, b) => (b > 1 ? `Now showing ${b} vessels on a shared manifold.` : 'Now showing one vessel.'), monitoring: (a, b) => (b ? 'Environmental sensor mast added.' : 'Environmental sensor mast removed.'), length: (a, b) => (b > a ? 'Longer hull shown for the larger load.' : 'Shorter hull shown.'), rov: (a, b) => (b ? 'Remotely operated vehicle shown for this depth.' : 'Remotely operated vehicle removed.'), feet: (a, b) => (b > a ? 'Larger foot plates shown for soft mud.' : 'Standard foot plates shown.') },
  space: { count: (a, b) => (b > 1 ? `Now showing ${b} payload modules in line.` : 'Now showing one payload module.'), wings: (a, b) => (b > a ? 'Longer solar arrays shown.' : 'Shorter solar arrays shown.'), radiators: (a, b) => (b > a ? 'Second radiator shown.' : 'One radiator shown for the smaller power budget.'), shield: (a, b) => (b === 'standard' ? 'Shield layers removed from the payload panels.' : 'Shield layers on the payload panels updated.'), optical: (a, b) => (b ? 'Optical terminal added.' : 'Optical terminal removed.'), radio: (a, b) => (b ? 'Radio antenna added.' : 'Radio antenna removed.'), earthObs: (a, b) => (b ? 'Observation sensor added.' : 'Observation sensor removed.') },
};
/** What to say on the stage after question `id` changed. inside: true when only the interior changed. */
export function changeNote(env, id, before, after, s) {
  const keys = Object.keys(after).filter(k => !same(before[k], after[k]));
  if (keys.length) { const k = keys.find(q => !INSIDE.includes(q)) || keys[0], c = s.cfg[env]; let text = SAID[env][k]?.(before[k], after[k]) || 'The model was updated.';
    if (env === 'earth' && INSIDE.includes(k) && (c.cooling === 'advise' || c.gpu === 'advise')) text += ' The interior is a placeholder until engineering advises.'; return { text, inside: keys.every(q => INSIDE.includes(q)) }; }
  return { text: DRAWN[env].includes(id) ? 'The concept model stays the same.' : 'Recorded for engineering review. This answer does not change the concept model.', inside: false };
}
const lower = t => t.replace(/^[A-Z]/, l => l.toLowerCase());
const CAP = { 50: 1, 150: 2, 500: 3, '500+': 4 }, SUP = { p50: 1, p150: 2, p500: 3, p1000: 4, 'p1000+': 5 };
/** Answers that contradict each other or need a second look. Each names the questions involved. */
export function conflicts(s) {
  const e = s.env, c = s.cfg[e], out = [], Q = id => QUESTIONS[e].find(x => x.id === id), add = (text, ...ids) => out.push({ text, ids });
  if (e === 'earth') {
    if (c.power === 'none') add('The site has no grid supply. Define generation for the computing load and cooling.', 'power', ...(CAP[c.capacity] ? ['capacity'] : []));
    else if (CAP[c.capacity] && SUP[c.power] && CAP[c.capacity] > SUP[c.power]) add(`The computing load you asked for (${show(Q('capacity'), c.capacity)}) is larger than the power you listed (${lower(show(Q('power'), c.power))}). Increase supply or phase the deployment.`, 'capacity', 'power');
    else if (CAP[c.capacity] && CAP[c.capacity] === SUP[c.power]) add('Supply and computing load are in the same range. Confirm headroom for cooling and power conversion.', 'capacity', 'power');
    if (c.gpu === 'dense' && c.cooling === 'air') add('Mostly-GPU hardware with air-cooled racks: check rack density, or consider immersion cooling.', 'gpu', 'cooling');
    if ((c.redundancy === 'n1' || c.redundancy === '2n') && c.net.length === 1) add('You asked for redundancy but listed one network link. Confirm whether a second route is needed.', 'redundancy', 'net');
    if (c.power === 'none' && c.battery === 'bridge') add('Off-grid operation with ride-through battery only: confirm continuous generation.', 'battery', 'power');
  }
  if (e === 'ocean' && c.depth === 'deep') add('Depths beyond 200 m need a separate pressure-hull concept.', 'depth');
  if (e === 'space') { if (c.shield === 'standard' && (c.orbit === 'geo' || c.orbit === 'lunar')) add('The chosen orbit has higher radiation. Review shielding beyond software fault tolerance.', 'shield', 'orbit'); if (c.net.length && !c.net.includes('radio')) add(`No radio link selected. Confirm how the platform is commanded ${c.net.includes('optical') ? 'if the optical link is blocked' : 'from the ground'}.`, 'net'); }
  return out;
}
/** Every open question with the row it concerns: conflicts first, then what engineering settles. */
export function openItems(s) {
  const e = s.env, c = s.cfg[e], d = s.dep[e], name = id => { const x = QUESTIONS[e].find(k => k.id === id); return x.short || x.title; }, out = conflicts(s).map(k => ({ ...k, kind: 'check', label: k.ids.map(name).join(' / ') }));
  if (e === 'earth' && !d.infra.includes('road')) out.push({ text: 'Confirm truck and crane access for a loaded container.', ids: [], kind: 'open', label: 'Site access' });
  if (e === 'ocean') out.push({ text: 'Complete the hull design review, pressure test plan and corrosion protection for the site.', ids: [], kind: 'open', label: 'Hull' }, { text: 'Identify marine permits and environmental baseline requirements.', ids: [], kind: 'open', label: 'Permits' });
  if (e === 'space') out.push({ text: 'Close the thermal budget: radiator area against computing load.', ids: [], kind: 'open', label: 'Thermal budget' }, { text: 'Define launch vehicle limits for mass, volume and vibration.', ids: [], kind: 'open', label: 'Launch' });
  for (const x of QUESTIONS[e]) if (c[x.id] === 'advise' || (x.type === 'multi' && !c[x.id].length)) x.ask && out.push({ text: x.ask, ids: [x.id], kind: 'open', label: x.short || x.title });
  if (d.ready === 'search') out.push({ text: e === 'earth' ? 'Select and assess a site.' : e === 'ocean' ? 'Select a deployment area and test basin.' : 'Define the mission and its data products.', ids: [], kind: 'open', label: DEPLOY[e].find(x => x.id === 'ready').title });
  return out.filter((k, i) => out.findIndex(q => q.text === k.text) === i);
}
export const openQuestions = s => openItems(s).map(k => k.text);
/** Rows are [label, value, { step, q, src }]: q is the data-q of the question, src is 'advise' | 'start' | 'you' | undefined. */
export function summary(s) {
  const e = s.env, E = ENVS[e], num = s.cfg[e].count, Q = QUESTIONS[e];
  return [
    { title: 'Product', step: 0, rows: [['Product', E.name, { step: 0, q: 'env' }], ['Quantity', quantity(e, num), { step: 2, q: 'cfg-count', src: source(s, Q.find(x => x.id === 'count'), e) }], ['Program status', E.status, {}], ['Application', APPS.find(a => a[0] === s.app)?.[1] || 'Not specified', { step: 1, q: 'app' }]] },
    { title: 'Requested specifications', step: 2, rows: Q.filter(x => x.id !== 'count').map(x => [x.title, show(x, s.cfg[e][x.id]), { step: 2, q: 'cfg-' + x.id, src: source(s, x, e) }]) },
    { title: 'Deployment requirements', step: 3, rows: DEPLOY[e].map(x => [x.title.replace('When would you like to deploy?', 'Desired timeline').replace(/\?$/, ''), show(x, s.dep[e][x.id]), { step: 3, q: 'dep-' + x.id }]) },
  ];
}
let CC; export function countries() {
  if (CC) return CC; const codes = 'AF AL DZ AD AO AG AR AM AU AT AZ BS BH BD BB BY BE BZ BJ BT BO BA BW BR BN BG BF BI KH CM CA CV CF TD CL CN CO KM CG CD CR CI HR CU CY CZ DK DJ DM DO EC EG SV GQ ER EE SZ ET FJ FI FR GA GM GE DE GH GR GL GD GT GN GW GY HT HN HK HU IS IN ID IR IQ IE IL IT JM JP JO KZ KE KI KP KR KW KG LA LV LB LS LR LY LI LT LU MO MG MW MY MV ML MT MH MR MU MX FM MD MC MN ME MA MZ MM NA NR NP NL NZ NI NE NG MK NO OM PK PW PS PA PG PY PE PH PL PT PR QA RO RU RW KN LC VC WS SM ST SA SN RS SC SL SG SK SI SB SO ZA SS ES LK SD SR SE CH SY TW TJ TZ TH TL TG TO TT TN TR TM TV UG UA AE GB US UY UZ VU VA VE VN YE ZM ZW AQ'.split(' ');
  let n; try { n = new Intl.DisplayNames(['en'], { type: 'region' }); } catch { n = { of: c => c }; } return (CC = codes.map(c => n.of(c)).sort((a, b) => a.localeCompare(b)));
}
