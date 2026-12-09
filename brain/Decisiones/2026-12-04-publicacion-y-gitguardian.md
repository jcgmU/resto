# Publicacion en repo publico y alertas de GitGuardian

- **Fecha:** 2026-12-04
- **Estado:** aceptado (decisiones del usuario)

## Contexto
`jcgmU/resto` es publico (1 fork) y `origin/main` ya traia 67 archivos de `brain/`.

## Decision
1. Se publica sin los cambios de `brain/`: rama `feat/integracion-roles-y-pedidos` (`2205ec0`), un solo commit sobre `origin/main`. PR sin abrir.
2. `integracion/main-wip` NO se sube tal cual: su historial contiene las notas.
3. GitGuardian: ignorados como credencial de prueba #16048121 (`postgres`, 9 ubicaciones, incluye `py_dj_be`), #38115512-14 y #42708144. #14456555 (clave Google Maps de TiendaOnline) resuelto como revocado: el usuario la borro y GitGuardian la marca Invalid.
4. `jcgmU/py_dj_be`: subida `fix/settings-secrets` (`59a0702`), sin PR.

## Consecuencias
- Para publicar el arreglo JWT hay que crear una rama nueva del mismo modo (commit-tree sobre origin con `brain/` de origin/main), solo si el usuario lo pide.
- Las llaves ePayco de TiendaOnline siguen sin desactivar (incidente abierto).
