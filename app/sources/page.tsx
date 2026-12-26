import { livePages } from '@/lib/hosting'
import Library from '@/components/Library'
import { studies, policies } from '@/lib/content'
import Link from 'next/link'
export const metadata = { title: 'Sources & methods' }
export default function Sources() {
  return (
    <div className="wrap inside">
      <div className="kicker">
        <span />
        Sources &amp; methods
      </div>
      <h1>Research library</h1>
      <p className="lead">
        Read short digests and follow each citation to the paper or regulatory document.
      </p>
      <div className="source-layout">
        <Library
          studies={studies.map(({ id, venue, title, url, kind, year, abstract, compounds }) => ({
            id,
            venue,
            title,
            url,
            kind,
            year,
            abstract,
            compounds,
          }))}
        />
        <aside className="panel bg-[#f5f7f4] text-[15px] space-y-4">
          <h2 className="text-[26px]">How it works</h2>
          <p>
            PsychNet uses a curated selection of studies, reviews and FDA documents. Study descriptions
            are original summaries. Check the population, comparison group and follow-up before drawing
            conclusions.
          </p>
          <p>
            Research Q&amp;A matches compounds and topic tags. An optional model can select from those
            passages. Each answer uses the stored wording and citation links. Some questions will have no
            match.
          </p>
          <p>
            Trial participation and regulatory approval are distinct. This collection may miss newer
            findings and cannot assess personal risk.
          </p>
          <a
            className="text-link"
            href="https://www.ncbi.nlm.nih.gov/home/about/policies/"
            target="_blank"
            rel="noreferrer"
          >
            PubMed · NCBI disclaimer ↗
          </a>
          {livePages && (
            <>
              <h2 className="text-[26px] mt-7">AI and privacy</h2>
              <p>
                On a supported device,{' '}
                <a
                  href="https://huggingface.co/cross-encoder/ms-marco-TinyBERT-L2-v2"
                  className="underline"
                >
                  TinyBERT
                </a>{' '}
                ranks cited passages, bill clauses and civic requests in your browser. The first use
                loads up to 20 MB. Your questions, bill text and notes stay on this device. If the model
                cannot load, results use local search or templates.
              </p>
              <p>
                The representative finder sends a ZIP area point to the{' '}
                <a className="underline" href="https://tigerweb.geo.census.gov/">
                  U.S. Census Bureau
                </a>
                . GitHub hosts the site and public office records. Districts are approximate. Check the
                officeholder and address using an official directory.
              </p>
            </>
          )}
          <h2 className="text-[26px] mt-7">Policy sources</h2>
          <p>
            Each reviewed jurisdiction includes dated findings and links to legislation, public agencies
            and local records.
          </p>
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            {policies.map((p) => (
              <Link className="text-link" key={p.code} href={'/policy/' + p.code.toLowerCase()}>
                {p.name}
              </Link>
            ))}
          </div>
          <p className="text-xs muted">
            ZIP data adapted from{' '}
            <a className="underline" href="https://www.geonames.org/">
              GeoNames
            </a>{' '}
            under{' '}
            <a className="underline" href="https://creativecommons.org/licenses/by/4.0/">
              CC BY 4.0
            </a>
            . Map derived from{' '}
            <a className="underline" href="https://github.com/topojson/us-atlas">
              U.S. Atlas
            </a>
            . Compound diagrams use{' '}
            <a className="underline" href="https://pubchem.ncbi.nlm.nih.gov/">
              PubChem
            </a>{' '}
            structures.
          </p>
        </aside>
      </div>
    </div>
  )
}
