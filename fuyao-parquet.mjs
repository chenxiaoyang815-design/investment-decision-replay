import { parquetMetadataAsync, parquetReadObjects } from 'hyparquet';
import { compressors } from 'hyparquet-compressors';
import { getOperation, queryOperation } from './fuyao-endpoints.mjs';
import { MarketError } from './market.mjs';

const sources = new Set(['daily-k','daily-k-10d','adjustment-factors']);
const vendorHost = 'o.thsi.cn';
const pageSize = 120;
const maxRange = 24 * 1024 * 1024;

export function parquetRequest(params) {
  const dataset = params.get('dataset');
  const start = params.get('start') ?? '0';
  if (!sources.has(dataset) || !/^\d{1,10}$/.test(start) ||
      [...params.keys()].some(key=>!['dataset','start'].includes(key) || params.getAll(key).length !== 1)) {
    throw new MarketError('input','请选择支持的扶摇导出文件及起始行。');
  }
  return {dataset,rowStart:Number(start)};
}

async function remoteBuffer(download,fetcher,signal) {
  const url = new URL(download);
  if (url.origin !== 'https://'+vendorHost || url.username || url.password) {
    throw new MarketError('invalid','扶摇文件不在已验证的下载域名。');
  }
  let transferred = 0;
  async function part(start,end) {
    const size = end-start;
    if (size < 1 || size > maxRange || transferred+size > maxRange) {
      throw new MarketError('too_large','所选 Parquet 区间超出单次预览容量。');
    }
    transferred += size;
    const response = await fetcher(url,{headers:{Range:'bytes='+start+'-'+(end-1)},signal,redirect:'error'});
    const range = response.headers.get('content-range')?.match(/^bytes (\d+)-(\d+)\/(\d+)$/);
    if (response.status !== 206 || Number(range?.[1]) !== start || Number(range?.[2]) !== end-1) {
      await response.body?.cancel().catch(()=>{});
      throw new MarketError('upstream_error','扶摇文件未返回对应的数据分段，请重试。');
    }
    const data = await response.arrayBuffer();
    if (data.byteLength !== size) throw new MarketError('invalid','扶摇文件分段长度异常。');
    return {data,length:Number(range[3])};
  }
  const header = await part(0,4);
  if (new TextDecoder().decode(header.data) !== 'PAR1' || !Number.isSafeInteger(header.length) || header.length < 12) {
    throw new MarketError('invalid','扶摇未返回有效的 Parquet 文件。');
  }
  return {byteLength:header.length,async slice(start,end = header.length) {
    if (start === end) return new ArrayBuffer(0);
    const partResult = await part(start,end);
    if (partResult.length !== header.length) throw new MarketError('invalid','预览期间扶摇文件已更新，请重新读取。');
    return partResult.data;
  }};
}

export async function readParquetPage({dataset,rowStart},env = process.env,fetcher = fetch) {
  const exportPath = '/api/dump/market-dumps/'+dataset+'/download-url';
  const link = await queryOperation(getOperation(exportPath),{},env,fetcher);
  if (link.state !== 'ok') return link;
  const operation = dataset === 'adjustment-factors' ? '/api/a-share/corporate-actions/adjustment-factors' : '/api/a-share/prices/historical';
  const file = await remoteBuffer(link.download,fetcher,AbortSignal.timeout(30000));
  const metadata = await parquetMetadataAsync(file);
  const totalRows = Number(metadata.num_rows);
  if (!Number.isSafeInteger(totalRows) || totalRows < 0) throw new MarketError('invalid','上游文件总行数无法读取。');
  if (rowStart >= totalRows && rowStart !== 0) throw new MarketError('input','起始行超过此文件实际行数。');
  const rowEnd = Math.min(totalRows,rowStart+pageSize);
  const datasetRows = rowEnd ? await parquetReadObjects({file,metadata,compressors,useOffsetIndex:true,rowStart,rowEnd}) : [];
  const item = datasetRows.map(row=>Object.fromEntries(Object.entries(row).map(([key,value])=>[
    key,typeof value === 'bigint' ? Number.isSafeInteger(Number(value)) ? Number(value) : String(value) : value
  ])));
  return {state:'ok',source:link.source,operation,data:{item},totalRows,rowStart,rowEnd,bytes:file.byteLength};
}
