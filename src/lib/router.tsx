import { useEffect, useState, type AnchorHTMLAttributes } from 'react'

function current() {
  const hash = window.location.hash.replace(/^#/, '')
  return hash.startsWith('/') ? hash : '/' + hash
}

// eslint-disable-next-line react-refresh/only-export-components
export function useRoute() {
  const [route, setRoute] = useState(current)
  useEffect(() => {
    const update = () => {
      setRoute(current())
      window.scrollTo({ top: 0 })
    }
    window.addEventListener('hashchange', update)
    return () => window.removeEventListener('hashchange', update)
  }, [])
  return route
}

// eslint-disable-next-line react-refresh/only-export-components
export function navigate(path: string) {
  window.location.hash = path
}

export function Link({ to, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { to: string }) {
  return <a href={'#' + to} {...props} />
}
