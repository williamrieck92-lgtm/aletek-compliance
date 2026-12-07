// Seed and config data, bundled as JSON so the same code runs on the server and on the device.
import fireTasks from '../../docs/seed/fire_tasks.json' with { type: 'json' };
import hseTasks from '../../docs/seed/hse_tasks.json' with { type: 'json' };
import sites from '../../docs/seed/sites.json' with { type: 'json' };
import siteFacts from '../../docs/seed/site_facts.json' with { type: 'json' };
import fireChecklist from '../../docs/seed/fire_checklist.json' with { type: 'json' };
import hseChecklist from '../../docs/seed/hse_checklist.json' with { type: 'json' };
import imsAuditChecklist from '../../docs/seed/ims_audit_checklist.json' with { type: 'json' };
import templateRules from '../../config/template_rules.json' with { type: 'json' };
import sitesOnboarding from '../../config/sites_onboarding.json' with { type: 'json' };
import siteFactRules from '../../config/site_fact_rules.json' with { type: 'json' };
import exampleFire from '../test/fixtures/example_fire_bundaberg.json' with { type: 'json' };
import exampleHse from '../test/fixtures/example_hse_mackay.json' with { type: 'json' };

export const DATA: Record<string, any> = {
  'docs/seed/fire_tasks.json': fireTasks,
  'docs/seed/hse_tasks.json': hseTasks,
  'docs/seed/sites.json': sites,
  'docs/seed/site_facts.json': siteFacts,
  'docs/seed/fire_checklist.json': fireChecklist,
  'docs/seed/hse_checklist.json': hseChecklist,
  'docs/seed/ims_audit_checklist.json': imsAuditChecklist,
  'config/template_rules.json': templateRules,
  'config/sites_onboarding.json': sitesOnboarding,
  'config/site_fact_rules.json': siteFactRules,
  'example_fire_bundaberg.json': exampleFire,
  'example_hse_mackay.json': exampleHse,
};

/** Deep copy so callers can't mutate the shared module data. */
export const readJson = (p: string) => {
  if (!(p in DATA)) throw new Error(`Unknown data file ${p}`);
  return structuredClone(DATA[p]);
};
