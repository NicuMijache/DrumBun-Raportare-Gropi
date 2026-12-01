import { useMe } from '@/api/queries'
import { Modal } from '@/components/Modal'
import { AuthForms } from './AuthForms'
import { ProfileForm } from './ProfileForm'

/**
 * Fereastra de logare / cont nou, obligatorie: harta se poate folosi doar după logare.
 * După primul login cu Google cere și completarea profilului (localitatea).
 */
export function AuthDialog() {
  const me = useMe()
  const user = me.data ?? null

  return (
    <Modal
      hero={!user}
      eyebrow={user ? undefined : 'Drum Bun · detecție automată cu AI'}
      title={
        user ? (
          'Completează profilul'
        ) : (
          <>
            Vezi groapa.
            <br />
            <span className="text-(--accent-text)">Raporteaz-o.</span>
          </>
        )
      }
      subtitle={user ? undefined : 'Intră în cont ca să vezi harta gropilor din oraș și să raportezi una nouă.'}
    >
      {user ? (
        <ProfileForm
          user={user}
          intro={
            <>
              Ești logat ca <span className="font-semibold text-(--text)">{user.email}</span>. Mai avem nevoie de
              câteva date ca să-ți terminăm contul.
            </>
          }
        />
      ) : (
        <AuthForms />
      )}
    </Modal>
  )
}
