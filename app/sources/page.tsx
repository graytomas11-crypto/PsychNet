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
      <div className="watch-links policy-live-links">
        <Link href="/updates/">Recent publications</Link>
        <Link href="/updates/?view=laws">State law sources</Link>
        <Link href="/updates/?view=bills">Bill activity</Link>
      </div>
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
            Daily checks cover PubMed via Europe PMC, federal schedules in the eCFR, state documents and
            Govbot legislative records. The{' '}
            <Link href="/updates/" className="underline">
              Updates page
            </Link>{' '}
            lists source links, dates and gaps. Reviewed profiles and PDFs are dated separately.
          </p>
          {livePages && (
            <p>
              For updates, GitHub receives a request for the same public file from every visitor,
              including their IP address. Questions, compound selections and location filters stay out of
              that request.
            </p>
          )}
          <p>
            PsychNet uses a curated selection of studies, reviews and FDA documents. Study descriptions
            are original summaries. Check the population, comparison group and follow-up before drawing
            conclusions.
          </p>
          <p>
            Research Q&amp;A matches compounds and topic tags to cited evidence. Generated findings use
            reviewed phrases linked to the matching study. Questions outside this library may have no
            supported answer.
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
              <h2 id="ai" className="text-[26px] mt-7">
                AI and privacy
              </h2>
              <p>
                Hosted AI is on by default for supported requests. Select “Hosted AI” to turn it off
                before submitting. The free{' '}
                <a href="https://aihorde.net/" className="underline" rel="noreferrer">
                  AI Horde
                </a>{' '}
                network uses volunteer servers that can read model prompts. The service sees your IP
                address. Hosted mode is for people over 13. Read the{' '}
                <a className="underline" href="https://aihorde.net/terms/" rel="noreferrer">
                  terms
                </a>{' '}
                and{' '}
                <a className="underline" href="https://aihorde.net/privacy/" rel="noreferrer">
                  privacy policy
                </a>
                .
              </p>
              <p>
                Your question, pasted bill, ZIP, name, recipient and personal note stay out of AI
                requests. Llama receives reviewed research and a topic category, reviewed legislative
                language or editing choices for a pasted bill, or a general issue, office level, format
                and emphasis for a draft. Those categories can reveal sensitive interests.
              </p>
              <p>
                The browser verifies each generated finding against reviewed wording before adding
                citation links. Bill summaries cover three selected provisions. Check the original for
                exceptions and review every draft. A busy or unavailable service can return local results
                instead. Each result identifies its method.
              </p>
              <p>
                Turning hosted AI off enables local search and templates, with optional on-device ranking
                by{' '}
                <a
                  className="underline"
                  href="https://huggingface.co/cross-encoder/ms-marco-TinyBERT-L2-v2"
                >
                  TinyBERT
                </a>{' '}
                (up to 20 MB from this site). No generative model download is needed.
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
