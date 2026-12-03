-- BabyCare: automatically create purchase/sale records and journals from stock movements.
-- Run after schema.sql, return_accounting_migration.sql, and sales_purchase_migration.sql.
-- Assumption: generic stock-in is a cash purchase from the product's default supplier;
-- generic stock-out is a cash sale. Retur and transaction-specific movements are excluded.

begin;

alter table public.penjualan
  add column if not exists source_movement_id bigint
  references public.stock_movements(id) on delete restrict;
alter table public.pembelian
  add column if not exists source_movement_id bigint
  references public.stock_movements(id) on delete restrict;

create unique index if not exists penjualan_source_movement_unique
  on public.penjualan(source_movement_id)
  where source_movement_id is not null;
create unique index if not exists pembelian_source_movement_unique
  on public.pembelian(source_movement_id)
  where source_movement_id is not null;

create or replace function public.post_stock_movement_to_accounting(p_movement_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_movement public.stock_movements%rowtype;
  v_product public.products%rowtype;
  v_sale_id bigint;
  v_purchase_id bigint;
  v_journal_id bigint;
  v_number text;
  v_previous_stock bigint;
  v_previous_cost numeric(14, 2);
  v_unit_cost numeric(14, 2);
  v_sale_total numeric(14, 2);
  v_cost_total numeric(14, 2);
  v_cash_coa bigint;
  v_inventory_coa bigint;
  v_sales_coa bigint;
  v_cogs_coa bigint;
begin
  select * into v_movement
    from public.stock_movements
    where id = p_movement_id;
  if not found then
    raise exception 'Pergerakan stok tidak ditemukan.' using errcode = '23503';
  end if;

  if coalesce(v_movement.notes, '') ilike 'Retur %'
    or coalesce(v_movement.notes, '') ilike 'Penjualan PJL-%'
    or coalesce(v_movement.notes, '') ilike 'Pembelian PBL-%' then
    return;
  end if;
  if exists (select 1 from public.penjualan where source_movement_id = p_movement_id)
    or exists (select 1 from public.pembelian where source_movement_id = p_movement_id) then
    return;
  end if;

  select * into v_product
    from public.products
    where id = v_movement.product_id
    for update;
  if not found then
    raise exception 'Produk pada pergerakan stok tidak ditemukan.' using errcode = '23503';
  end if;

  select coalesce(sum(case when type = 'in' then quantity else -quantity end), 0)
    into v_previous_stock
    from public.stock_movements
    where product_id = v_movement.product_id;
  v_previous_stock := v_product.stock - v_previous_stock;
  select v_previous_stock + coalesce(sum(case when type = 'in' then quantity else -quantity end), 0)
    into v_previous_stock
    from public.stock_movements
    where product_id = v_movement.product_id
      and (created_at, id) < (v_movement.created_at, v_movement.id);

  v_previous_cost := case
    when v_product.cost_price > 0 then v_product.cost_price
    else v_product.price
  end;
  if v_movement.type = 'in' then
    v_unit_cost := v_previous_cost;
    if v_unit_cost <= 0 then
      raise exception 'Produk % memerlukan harga jual atau HPP awal untuk mencatat stok masuk otomatis.', v_product.sku using errcode = '23514';
    end if;

    insert into public.pembelian (
      no_pembelian, tanggal, supplier_id, metode_pembayaran, keterangan, source_movement_id
    ) values (
      'PBL-STK-' || v_movement.id,
      v_movement.created_at::date,
      v_product.supplier_id,
      'tunai',
      coalesce(nullif(btrim(v_movement.notes), ''), 'Pembelian stok otomatis'),
      v_movement.id
    ) returning id into v_purchase_id;

    insert into public.pembelian_detail (pembelian_id, product_id, qty, harga_beli)
    values (v_purchase_id, v_product.id, v_movement.quantity, v_unit_cost);

    update public.products
      set cost_price = case
        when v_previous_stock <= 0 then v_unit_cost
        else round(
          (v_previous_stock * v_previous_cost + v_movement.quantity * v_unit_cost)
          / (v_previous_stock + v_movement.quantity), 2
        )
      end
      where id = v_product.id;

    select id into v_cash_coa from public.coa where kode = '1-101' and aktif;
    select id into v_inventory_coa from public.coa where kode = '1-102' and aktif;
    if v_cash_coa is null or v_inventory_coa is null then
      raise exception 'Akun Kas dan Persediaan harus aktif untuk jurnal pembelian.' using errcode = '23514';
    end if;

    insert into public.jurnal (no_jurnal, tanggal, sumber, sumber_id, keterangan)
    values (
      'JRN-PBL-STK-' || v_movement.id, v_movement.created_at::date, 'pembelian',
      v_purchase_id, 'Otomatis dari stok masuk ' || v_movement.id
    ) returning id into v_journal_id;

    insert into public.jurnal_detail (jurnal_id, coa_id, debit, kredit, keterangan)
    values
      (v_journal_id, v_inventory_coa, v_unit_cost * v_movement.quantity, 0, 'Persediaan dari stok masuk'),
      (v_journal_id, v_cash_coa, 0, v_unit_cost * v_movement.quantity, 'Pembelian stok tunai');
    return;
  end if;

  v_unit_cost := v_previous_cost;
  if v_product.price <= 0 or v_unit_cost <= 0 then
    raise exception 'Produk % memerlukan harga jual dan HPP untuk mencatat stok keluar otomatis.', v_product.sku using errcode = '23514';
  end if;
  if v_product.cost_price <= 0 then
    update public.products set cost_price = v_unit_cost where id = v_product.id;
  end if;

  v_sale_total := v_product.price * v_movement.quantity;
  v_cost_total := v_unit_cost * v_movement.quantity;
  v_number := 'PJL-STK-' || v_movement.id;

  insert into public.penjualan (
    no_penjualan, tanggal, metode_pembayaran, keterangan, source_movement_id
  ) values (
    v_number, v_movement.created_at::date, 'tunai',
    coalesce(nullif(btrim(v_movement.notes), ''), 'Penjualan stok otomatis'),
    v_movement.id
  ) returning id into v_sale_id;

  insert into public.penjualan_detail (penjualan_id, product_id, qty, harga_jual, harga_pokok)
  values (v_sale_id, v_product.id, v_movement.quantity, v_product.price, v_unit_cost);

  select id into v_cash_coa from public.coa where kode = '1-101' and aktif;
  select id into v_sales_coa from public.coa where kode = '4-101' and aktif;
  select id into v_cogs_coa from public.coa where kode = '5-101' and aktif;
  select id into v_inventory_coa from public.coa where kode = '1-102' and aktif;
  if v_cash_coa is null or v_sales_coa is null or v_cogs_coa is null or v_inventory_coa is null then
    raise exception 'Akun Kas, Penjualan, HPP, dan Persediaan harus aktif untuk jurnal penjualan.' using errcode = '23514';
  end if;

  insert into public.jurnal (no_jurnal, tanggal, sumber, sumber_id, keterangan)
  values ('JRN-' || v_number, v_movement.created_at::date, 'penjualan', v_sale_id, 'Otomatis dari stok keluar ' || v_movement.id)
  returning id into v_journal_id;

  insert into public.jurnal_detail (jurnal_id, coa_id, debit, kredit, keterangan)
  values
    (v_journal_id, v_cash_coa, v_sale_total, 0, 'Penjualan tunai otomatis'),
    (v_journal_id, v_sales_coa, 0, v_sale_total, 'Pendapatan penjualan'),
    (v_journal_id, v_cogs_coa, v_cost_total, 0, 'HPP berdasarkan biaya rata-rata'),
    (v_journal_id, v_inventory_coa, 0, v_cost_total, 'Pengurangan persediaan terjual');
end;
$$;

revoke all on function public.post_stock_movement_to_accounting(bigint) from public;

create or replace function public.on_stock_movement_create_accounting()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.post_stock_movement_to_accounting(new.id);
  return new;
end;
$$;

drop trigger if exists stock_movement_z_auto_accounting on public.stock_movements;
create trigger stock_movement_z_auto_accounting
after insert on public.stock_movements
for each row
execute function public.on_stock_movement_create_accounting();

do $$
declare
  movement_row record;
begin
  for movement_row in
    select id
    from public.stock_movements
    order by created_at, id
  loop
    perform public.post_stock_movement_to_accounting(movement_row.id);
  end loop;
end;
$$;

commit;
