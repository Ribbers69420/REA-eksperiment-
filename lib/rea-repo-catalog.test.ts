import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildToolFamilyScopeEnv,
  getAllAllowedRepoDocPaths,
  isAllowedRepoDocPath,
  isWorkflowAdvertised,
  normalizeGitHubMarkdown,
  REA_BRIDGES,
  REA_DOCUMENTATION_SECTIONS,
  REA_GUIDED_WORKFLOWS,
  REA_MANAGED_SKILLS,
  REA_REPO_META,
  REA_SHOWCASES,
  REA_SUPPORTED_TARGETS,
  REA_TOOL_FAMILIES,
  REA_TOOL_FAMILY_IDS,
  renderGuidedWorkflowArtifacts,
  type ReaToolFamilyId,
} from './rea-repo-catalog';

test('morluto/rea catalog contains all 55 targets, 19 tool families, 6 guided workflows, 12 bridges, 3 showcases, 9 skills, and 156 docs', () => {
  assert.equal(REA_REPO_META.fullName, 'morluto/rea');
  assert.equal(REA_REPO_META.version, '6.10.1');
  assert.equal(REA_SUPPORTED_TARGETS.length, 55);
  assert.equal(REA_TOOL_FAMILY_IDS.length, 19);
  assert.equal(REA_TOOL_FAMILIES.length, 19);
  assert.equal(REA_GUIDED_WORKFLOWS.length, 6);
  assert.equal(REA_BRIDGES.length, 12);
  assert.equal(REA_SHOWCASES.length, 3);
  assert.equal(REA_MANAGED_SKILLS.length, 9);
  assert.equal(REA_DOCUMENTATION_SECTIONS.length, 22);
  const totalDocs = REA_DOCUMENTATION_SECTIONS.reduce((acc, s) => acc + s.items.length, 0);
  assert.equal(totalDocs, 156);
});

test('isAllowedRepoDocPath strictly enforces allowlist and blocks traversal or external paths', () => {
  assert.equal(isAllowedRepoDocPath('README.md'), true);
  assert.equal(isAllowedRepoDocPath('docs/reference/supported-targets.md'), true);
  assert.equal(isAllowedRepoDocPath('.agents/skills/reverse-engineer-anything/SKILL.md'), true);
  assert.equal(isAllowedRepoDocPath('../etc/passwd'), false);
  assert.equal(isAllowedRepoDocPath('docs/../../package.json'), false);
  assert.equal(isAllowedRepoDocPath('/etc/passwd'), false);
  assert.equal(isAllowedRepoDocPath('https://evil.example/a.md'), false);
  assert.equal(isAllowedRepoDocPath('src/main.ts'), false);
  assert.ok(getAllAllowedRepoDocPaths().length >= 169);
});

test('normalizeGitHubMarkdown strips raw HTML wrappers and resolves relative links/images to GitHub', () => {
  const sample = `<div align="center">\n# REA\n![Flow](website/public/assets/figures/flow.svg)\nSee [Installation](docs/getting-started/installation.md).\n</div>`;
  const out = normalizeGitHubMarkdown(sample, 'README.md');
  assert.doesNotMatch(out, /<div|<\/div>/i);
  assert.doesNotMatch(out, /!\[Flow\]/);
  assert.match(out, /https:\/\/github\.com\/morluto\/rea\/blob\/8bb01b514ac766c0c3ecc8f362bd38186eaec9c2\/docs\/getting-started\/installation\.md/);
  assert.doesNotMatch(out, /\/blob\/main\//);
});

test('REA_MCP_TOOL_FAMILIES scoping accurately gates guided workflows and generates valid prompts/get JSON', () => {
  const minimalScope = new Set<ReaToolFamilyId>(['session', 'enhanced', 'application']);
  const inv = REA_GUIDED_WORKFLOWS.find((w) => w.id === 'investigate_feature')!;
  const crash = REA_GUIDED_WORKFLOWS.find((w) => w.id === 'trace_crash')!;

  assert.equal(isWorkflowAdvertised(inv, minimalScope), true);
  assert.equal(isWorkflowAdvertised(crash, minimalScope), false);

  const envLine = buildToolFamilyScopeEnv(minimalScope);
  assert.equal(envLine, 'REA_MCP_TOOL_FAMILIES=enhanced,application,session');

  const rendered = renderGuidedWorkflowArtifacts(
    inv,
    { feature: 'clipboard bridge', document: 'Notes' },
    minimalScope
  );
  assert.equal(rendered.advertised, true);
  assert.equal(rendered.missingFamilies.length, 0);
  const parsedRpc = JSON.parse(rendered.mcpGetRequestJson);
  assert.equal(parsedRpc.method, 'prompts/get');
  assert.equal(parsedRpc.params.name, 'investigate_feature');
  assert.equal(parsedRpc.params.arguments.feature, 'clipboard bridge');
  assert.match(rendered.cliCommand, /rea guided-workflows --action render --workflow-id investigate_feature/);
});
