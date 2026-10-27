import { useParams } from 'react-router-dom'
import TitleDetail from '../components/movie/TitleDetail'

export default function MovieDetailPage() {
  const { subjectId } = useParams()
  return <TitleDetail subjectId={subjectId} hintType="movie" />
}
