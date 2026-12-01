import { useMemo } from 'react'
import Supercluster from 'supercluster'
import type { Feature, Point } from 'geojson'
import type { BBox, ReportFeature, ReportProperties } from '@/api/types'

/*
  Gruparea markerelor se face în JS cu Supercluster (aceeași bibliotecă pe care
  MapLibre o folosește intern). Avantajul față de straturile WebGL ale hărții:
  markerele rămân elemente HTML, deci pot fi butoane accesibile (tastatură,
  aria-label), pot avea efect de sticlă și pot participa la animațiile Motion.
*/

/** Proprietățile pe care Supercluster le pune pe un grup. */
interface ClusterProperties {
  cluster: true
  cluster_id: number
  point_count: number
}

type Cluster = Feature<Point, ClusterProperties>
export type ClusterFeature = Cluster | ReportFeature

export function isCluster(f: ClusterFeature): f is Cluster {
  return 'cluster' in f.properties && f.properties.cluster === true
}

export function useClusters(features: ReportFeature[], bounds: BBox | null, zoom: number) {
  const index = useMemo(() => {
    const sc = new Supercluster<ReportProperties>({ radius: 64, maxZoom: 17 })
    sc.load(features)
    return sc
  }, [features])

  const clusters = useMemo<ClusterFeature[]>(
    () => (bounds ? (index.getClusters(bounds, Math.floor(zoom)) as ClusterFeature[]) : []),
    [index, bounds, zoom],
  )

  return { clusters, index }
}
