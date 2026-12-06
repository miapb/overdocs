import { describe, expect, it } from 'vitest';
import { readAirflow } from './airflow.ts';

const read = (content: string) => readAirflow({ path: 'dags/x.py', content });

describe('readAirflow', () => {
  it('reads a DAG with its schedule, the datasets it waits for and the ones it updates', () => {
    const src = [
      'from airflow import DAG',
      'from airflow.datasets import Dataset',
      "raw = Dataset('file://data/raw')",
      'clean: Dataset = Dataset(uri="file://data/clean")',
      '',
      'def make_task():',
      '    return PythonOperator(task_id="t", outlets=[clean])',
      '',
      'with DAG(',
      "    'clean_data',  # the id",
      "    description='Clean (and \"check\") the raw files',",
      '    schedule=(raw & Dataset("s3://other")),',
      '    start_date=datetime(2025, 1, 1),',
      ') as dag:',
      '    make_task()',
    ].join('\n');
    expect(read(src)).toEqual([
      {
        name: 'clean_data',
        file: 'dags/x.py',
        description: 'Clean (and "check") the raw files',
        schedule: 'datasets',
        consumes: ['s3://other', 'file://data/raw'],
        produces: ['file://data/clean'],
      },
    ]);
  });

  it('reads cron schedules, dag_id, @dag and several DAGs in one file', () => {
    const src = [
      'from airflow.sdk import dag, Asset, DAG',
      "out = Asset('file://out')",
      'a = DAG(dag_id="nightly", schedule=f"05 01 * * *")',
      't1 = EmptyOperator(task_id="t1", dag=a, outlets=[out])',
      'b = DAG("manual", schedule=None)',
      '@dag(schedule="@daily")',
      'def decorated():',
      '    pass',
    ].join('\n');
    expect(read(src).map(({ name, schedule, produces }) => ({ name, schedule, produces }))).toEqual([
      { name: 'nightly', schedule: '05 01 * * *', produces: ['file://out'] },
      { name: 'manual', schedule: undefined, produces: [] },
      { name: 'decorated', schedule: '@daily', produces: [] },
    ]);
  });

  it('skips comments, and keywords inside strings or nested calls', () => {
    const src = [
      'from airflow import DAG',
      '# old = DAG("commented")',
      'with DAG(',
      "    'real',",
      '    doc_md="""Runs on schedule="@hourly" (see \'notes\')""",',
      "    description='It\\'s (not) done',",
      '    default_args=dict(schedule="@weekly"),',
      '    schedule="@daily",  # was None, (sic',
      '):',
      '    t = EmptyOperator(task_id="t")  # outlets=[Dataset("file://old")]',
    ].join('\n');
    expect(read(src)).toEqual([{ name: 'real', file: 'dags/x.py', description: "It's (not) done", schedule: '@daily', consumes: [], produces: [] }]);
  });

  it('ignores Python files that are not Airflow DAGs', () => {
    expect(read('def DAG(x):\n    return x\n\nDAG("nope")')).toEqual([]);
    expect(read('# not airflow, just a name\nDAG("nope")')).toEqual([]);
  });
});
