import { spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { writeIbptFixture } from '../../modules/nfe/testing/ibpt-fixture';

/**
 * `scripts/fiscal-reminders.sh` on a throwaway project with fixture data. A fake `git` answers the
 * two `ls-remote` calls, so no test reaches the network.
 */
const SCRIPTS = resolve(__dirname, '../../../../scripts');
const COMMIT = 'a'.repeat(40);
const DATE_TITLE = '## Lembrete fiscal: Data de teste em 01/03/2027';

function project({ latest = '1.7.2', commit = COMMIT, gitFails = false } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'fiscal-reminders-'));
  const write = (path: string, content: string, mode = 0o644) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content, { mode });
  };
  cpSync(SCRIPTS, join(root, 'scripts'), { recursive: true });
  write(
    'docs/fiscal/fiscal-dates.json',
    JSON.stringify([
      {
        date: '2027-03-01',
        title: 'Data de teste',
        what: 'O que muda',
        who: 'Todos',
        check: 'Conferir',
        sources: ['docs/fiscal/limitations.md'],
      },
    ]),
  );
  write(
    'docs/fiscal/receita-versions.json',
    JSON.stringify({
      'calculadora-rtc-gerador-danfse': '1.7.2',
      'calculadora-rtc-simples-nacional': '1.7.2',
    }),
  );
  write(
    'deploy/Dockerfile.rtc',
    `ARG RTC_TAG=1.7.2\nARG RTC_COMMIT=${COMMIT}\n`,
  );
  const tables = 'api/src/modules/nfe/infra/ibpt/data';
  mkdirSync(join(root, tables), { recursive: true });
  writeIbptFixture(undefined, join(root, tables));
  write(
    'bin/git',
    gitFails
      ? '#!/bin/sh\nexit 128\n'
      : `#!/bin/sh
case "$*" in
  *--tags*regime-regular*) printf 'x\\trefs/tags/1.7.2\\nx\\trefs/tags/${latest}\\nx\\trefs/tags/9.0.0-beta\\n' ;;
  *--tags*) printf 'x\\trefs/tags/1.7.2\\n' ;;
  *) printf '${commit}\\trefs/tags/1.7.2\\n' ;;
esac
`,
    0o755,
  );
  return root;
}

function run(root: string, ...args: string[]) {
  return spawnSync(
    'bash',
    [join(root, 'scripts/fiscal-reminders.sh'), ...args],
    {
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${join(root, 'bin')}${delimiter}${process.env.PATH}`,
      },
    },
  );
}

describe('scripts/fiscal-reminders.sh', () => {
  it('prints nothing when there is nothing to report', () => {
    const result = run(project(), '--today', '2026-10-01');
    expect(result.stdout).toBe('');
    expect(result.status).toBe(0);
  });

  it('reports each reminder once, 30 and 7 days ahead', () => {
    const root = project();
    const seen = join(root, 'seen.txt');
    const at = (day: string) =>
      run(root, '--seen', seen, '--today', day).stdout;

    expect(at('2027-01-29')).not.toContain(DATE_TITLE);
    expect(at('2027-01-30')).toContain(`${DATE_TITLE} (30 dias)`);
    expect(at('2027-01-31')).toBe('');
    expect(at('2027-02-22')).toContain(`${DATE_TITLE} (7 dias)`);
    expect(at('2027-02-23')).toBe('');
  });

  it('reports on the day itself, and never after it', () => {
    const root = project();
    const at = (day: string) => run(root, '--today', day).stdout;

    expect(at('2027-03-01')).toContain(DATE_TITLE);
    expect(at('2027-03-02')).not.toContain(DATE_TITLE);
  });

  it('saves nothing without --seen', () => {
    const root = project();
    const args = ['--today', '2027-02-22'];
    expect(run(root, ...args).stdout).toContain(DATE_TITLE);
    expect(run(root, ...args).stdout).toContain(DATE_TITLE);
    expect(existsSync(join(root, 'seen.txt'))).toBe(false);
  });

  it('reports a new Receita version and ignores pre-releases', () => {
    const result = run(project({ latest: '1.7.10' }), '--today', '2026-10-01');
    expect(result.stdout).toContain(
      '## Receita: calculadora-rtc-regime-regular 1.7.10 disponível (usamos 1.7.2)',
    );
    expect(result.stdout).toContain(
      '1. Antes de tudo, leia a decisão sobre a Calculadora RTC em docs/fiscal/limitations.md',
    );
    expect(result.stdout).not.toContain('9.0.0-beta');
    expect(result.status).toBe(0);
  });

  it('reports a tag that the Receita moved', () => {
    const result = run(
      project({ commit: 'b'.repeat(40) }),
      '--today',
      '2026-10-01',
    );
    expect(result.stdout).toContain(
      '## Receita: tag 1.7.2 de calculadora-rtc-regime-regular foi movida',
    );
  });

  it('reports the IBPT tables to renew once a month', () => {
    const root = project();
    const seen = join(root, 'seen.txt');
    const args = ['--seen', seen, '--today', '2026-12-15'];
    const result = run(root, ...args);
    expect(result.stdout).toContain('## Renovar as tabelas IBPT (2026-12)');
    expect(result.stdout).toContain('SP: tabela vence em 2026-12-31');
    expect(readFileSync(seen, 'utf8')).toBe(
      'Renovar as tabelas IBPT (2026-12)\n',
    );
    expect(run(root, ...args).stdout).toBe('');
  });

  it('fails, and still runs the other checks, when the Receita cannot be read', () => {
    const result = run(project({ gitFails: true }), '--today', '2027-02-22');
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('FALHA: versões da Receita');
    expect(result.stdout).toContain(DATE_TITLE);
  });

  it('fails when the list of dates is invalid', () => {
    const root = project();
    writeFileSync(join(root, 'docs/fiscal/fiscal-dates.json'), '{');
    const result = run(root, '--today', '2026-10-01');
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('FALHA: datas fiscais');
  });
});
