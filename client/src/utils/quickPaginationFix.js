// Quick pagination fix for freezing organisms
import axios from 'axios';

// Always use paginated loading for kpneumo
export async function loadOrganismQuickly(organism, onProgress = () => {}) {
  console.log(`🚀 [QUICK FIX] Loading ${organism} with pagination`);

  try {
    // Map organisms to their correct endpoint names
    const endpointMap = {
      styphi: 'STyphi',
      kpneumo: 'Kpneumo',
      ngono: 'Ngono',
      ecoli: 'Ecoli',
      decoli: 'DEcoli',
      shige: 'Shige',
      senterica: 'Senterica',
      sentericaints: 'Sentericaints',
      saureus: 'Saureus',
      strepneumo: 'Strepneumo',
    };

    const endpointName = endpointMap[organism] || organism;

    // Use the paginated endpoint that has proper field projections
    const pageSize = 3000;
    const CONCURRENCY = 5;
    const RETRIES = 3;
    const RETRY_DELAY_MS = 750;
    const failedPages = [];
    let metadata = null;

    // Fetch page 1 first to discover totalPages and capture metadata
    onProgress(`Loading page 1...`);
    const firstResponse = await axios.get(`/api/getDataFor${endpointName}`, {
      params: { page: 1, limit: pageSize },
      timeout: 60000,
    });

    const firstPageData = firstResponse.data.data || firstResponse.data || [];
    if (firstResponse.data.metadata) {
      metadata = firstResponse.data.metadata;
      console.log(`📊 [QUICK FIX] Got metadata for ${organism}:`, {
        years: metadata.years?.length,
        countries: metadata.countries?.length,
        genotypes: metadata.genotypes?.length,
      });
    }

    const totalPages = firstResponse.data.pagination?.totalPages ?? 1;
    // The server counts the collection on page 1. Keep it: it is the only
    // figure that can tell a complete load from a partial one, and a partial
    // one used to reach the dashboard looking like the whole dataset.
    const totalDocuments = firstResponse.data.pagination?.totalDocuments ?? null;
    console.log(`📄 [QUICK FIX] Page 1/${totalPages}: ${firstPageData.length} records`);

    // Fetch remaining pages in parallel, CONCURRENCY at a time
    const remainingPages = Array.from({ length: totalPages - 1 }, (_, i) => i + 2);
    const extraData = new Array(remainingPages.length);

    for (let i = 0; i < remainingPages.length; i += CONCURRENCY) {
      const chunk = remainingPages.slice(i, i + CONCURRENCY);
      onProgress(`Loading pages ${chunk[0]}–${chunk[chunk.length - 1]} of ${totalPages}...`);

      const responses = await Promise.allSettled(
        chunk.map(p =>
          axios.get(`/api/getDataFor${endpointName}`, {
            params: { page: p, limit: pageSize },
            timeout: 60000,
          }),
        ),
      );

      for (let j = 0; j < responses.length; j++) {
        const result = responses[j];
        if (result.status === 'fulfilled') {
          const pageData = result.value.data.data || result.value.data || [];
          extraData[i + j] = pageData;
          console.log(`📄 [QUICK FIX] Page ${chunk[j]}/${totalPages}: ${pageData.length} records`);
          continue;
        }

        // A page that fails is retried rather than replaced by an empty one.
        // An empty page here is indistinguishable from a page the collection
        // really has nothing on, so the dashboard would render a short dataset
        // as if it were complete: that is how S. aureus came to show 6,000
        // genomes of 98,944 while the server was busy.
        console.warn(`⚠️ [QUICK FIX] Page ${chunk[j]} failed, retrying:`, result.reason);
        let retried = null;
        for (let attempt = 1; attempt <= RETRIES && retried === null; attempt += 1) {
          await new Promise(resolve => setTimeout(resolve, attempt * RETRY_DELAY_MS));
          try {
            const response = await axios.get(`/api/getDataFor${endpointName}`, {
              params: { page: chunk[j], limit: pageSize },
              timeout: 60000,
            });
            retried = response.data.data || response.data || [];
          } catch (retryError) {
            console.warn(`⚠️ [QUICK FIX] Page ${chunk[j]} retry ${attempt}/${RETRIES} failed:`, retryError);
          }
        }
        if (retried === null) {
          failedPages.push(chunk[j]);
          extraData[i + j] = [];
        } else {
          extraData[i + j] = retried;
          console.log(`📄 [QUICK FIX] Page ${chunk[j]}/${totalPages}: ${retried.length} records (after retry)`);
        }
      }
    }

    const allData = [firstPageData, ...extraData].flat();

    // Fail loudly on a short load. Returning what arrived would put a number
    // on the dashboard that looks like a finding, and a curator has no way to
    // tell it from the real one.
    if (failedPages.length) {
      throw new Error(
        `${organism}: ${failedPages.length} of ${totalPages} pages could not be loaded ` +
          `(pages ${failedPages.slice(0, 10).join(', ')}${failedPages.length > 10 ? ', …' : ''}). ` +
          'Showing partial data would misreport the collection size, so nothing is shown.',
      );
    }
    if (totalDocuments !== null && allData.length !== totalDocuments) {
      throw new Error(
        `${organism}: loaded ${allData.length} records but the server reports ${totalDocuments}. ` +
          'Refusing a partial dataset.',
      );
    }

    console.log(`✅ [QUICK FIX] Loaded total of ${allData.length} records for ${organism}`);
    
    // Return both the data and the metadata for fast initialization
    return { data: allData, metadata };
  } catch (error) {
    console.error(`❌ [QUICK FIX] Error loading ${organism}:`, error);
    throw error;
  }
}
