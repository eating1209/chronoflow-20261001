"""Idempotently copy existing application rows from the legacy SQLite file."""

from __future__ import annotations

from pathlib import Path

from sqlalchemy import MetaData, create_engine, inspect, select, text

from app.database import Base, engine as postgres_engine
from app import models  # noqa: F401


def main() -> None:
    source_path = Path(__file__).with_name("chronoflow.db")
    if not source_path.exists():
        print("No legacy SQLite database found; no rows copied.")
        return
    source_engine = create_engine(f"sqlite:///{source_path}")
    Base.metadata.create_all(postgres_engine)
    source_metadata = MetaData()
    source_metadata.reflect(bind=source_engine)
    source_tables = set(inspect(source_engine).get_table_names())
    with source_engine.connect() as source, postgres_engine.begin() as target:
        copied: dict[str, int] = {}
        for target_table in Base.metadata.sorted_tables:
            name = target_table.name
            if name not in source_tables:
                continue
            source_table = source_metadata.tables[name]
            available = set(source_table.c.keys()) & set(target_table.c.keys())
            primary_keys = [column.name for column in target_table.primary_key.columns]
            if not primary_keys or not set(primary_keys).issubset(available):
                continue
            rows = source.execute(select(source_table)).mappings().all()
            count = 0
            for row in rows:
                values = {column: row[column] for column in available}
                key = {column: values[column] for column in primary_keys}
                exists = target.execute(
                    select(*[target_table.c[column] for column in primary_keys]).where(
                        *[target_table.c[column] == value for column, value in key.items()]
                    )
                ).first()
                if exists is None:
                    target.execute(target_table.insert().values(**values))
                    count += 1
            copied[name] = count
            if primary_keys == ["id"] and "id" in target_table.c:
                sequence = target.execute(
                    text("SELECT pg_get_serial_sequence(:table_name, 'id')"),
                    {"table_name": name},
                ).scalar_one_or_none()
                if sequence:
                    target.execute(
                        text("SELECT setval(CAST(:sequence AS regclass), GREATEST((SELECT COALESCE(MAX(id), 1) FROM \"" + name + "\"), 1), EXISTS (SELECT 1 FROM \"" + name + "\"))"),
                        {"sequence": sequence},
                    )
    source_engine.dispose()
    print("Copied rows:", copied)


if __name__ == "__main__":
    main()
