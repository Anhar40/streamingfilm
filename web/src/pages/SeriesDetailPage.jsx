import { useParams } from 'react-router-dom'
import TitleDetail from '../components/movie/TitleDetail'

export default function SeriesDetailPage() {
  const { subjectId } = useParams()
  return <TitleDetail subjectId={subjectId} hintType="series" />
}
