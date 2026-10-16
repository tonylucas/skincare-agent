-- Live progress of a running analysis (TAC-179): the graph's step and, during the product
-- research, how many sheets are read. Written by the server as the run goes; the front
-- reads them with the row it already polls. Table-level grants cover the new columns.
alter table public.analysis_jobs
    add column stage smallint not null default 0 check (stage between 0 and 2),
    add column products_done smallint not null default 0 check (products_done >= 0),
    add column products_total smallint not null default 0 check (products_total >= 0);

comment on column public.analysis_jobs.stage is
    '0 product research, 1 diagnosis (or review), 2 recommendation; a review ends on 1.';
comment on column public.analysis_jobs.products_done is 'Product sheets read so far.';
comment on column public.analysis_jobs.products_total is 'Product sheets to read; 0 until known.';
