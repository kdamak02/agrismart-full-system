const fs = require('fs');
const path = require('path');

function basicValidate(parsed) {
  if (parsed.current) {
    const c = parsed.current;
    if (typeof c.temperature !== 'number') return 'current.temperature must be a number';
    if (typeof c.condition !== 'string') return 'current.condition must be a string';
    if (!c.recordedAt) return 'current.recordedAt is required';
    return null;
  }
  if (Array.isArray(parsed.forecast) && parsed.forecast.length > 0) {
    const f = parsed.forecast[0];
    if (typeof f.temperature !== 'number') return 'forecast[0].temperature must be a number';
    if (typeof f.condition !== 'string') return 'forecast[0].condition must be a string';
    if (!f.recordedAt) return 'forecast[0].recordedAt is required';
    return null;
  }
  return 'no current or forecast data found';
}

const fileArg = process.argv[2] || path.resolve(__dirname, '../../agrismart-ai/models/Weather latest/sample_model.json');
try {
  const raw = fs.readFileSync(fileArg, 'utf8');
  const parsed = JSON.parse(raw);
  const err = basicValidate(parsed);
  if (err) {
    console.error('VALIDATION FAILED:', err);
    process.exit(2);
  }
  console.log('VALID - model parsed successfully. Current sample:');
  console.log(JSON.stringify(parsed.current || parsed.forecast[0], null, 2));
  process.exit(0);
} catch (e) {
  console.error('ERROR reading/parsing file:', e.message);
  process.exit(1);
}
