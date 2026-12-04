-- Pasul 1: baza de date pentru Drum Bun (PostgreSQL 18 + PostGIS 3.7, local).
-- Se rulează o singură dată, ca administrator (postgres), din rădăcina proiectului:
--
--   psql -U postgres -h localhost -f backend/database/setup.sql
--
-- Poate fi rulat din nou fără probleme: ce există deja nu se recreează.
-- Nicio parolă nu stă în acest fișier: parola lui drumbun se tastează (ascunsă) la rulare.

\set ON_ERROR_STOP on
\encoding UTF8

-- 1. Utilizatorul aplicației: se poate loga, dar nu e administrator
--    (nu poate crea baze, roluri sau extensii).
SELECT 'CREATE ROLE drumbun LOGIN'
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'drumbun') \gexec

-- Parola: psql o cere de două ori, fără să o afișeze, și o trimite deja criptată (SCRAM).
\password drumbun

-- 2. Bazele, cu drumbun ca proprietar: cea a aplicației și una separată pentru teste.
SELECT 'CREATE DATABASE drumbun OWNER drumbun ENCODING ''UTF8'' TEMPLATE template0'
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'drumbun') \gexec

SELECT 'CREATE DATABASE drumbun_test OWNER drumbun ENCODING ''UTF8'' TEMPLATE template0'
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'drumbun_test') \gexec

-- 3. PostGIS în ambele baze. Doar administratorul îl poate instala; migrațiile EF doar verifică
--    că există (CREATE EXTENSION IF NOT EXISTS nu mai face nimic dacă e deja instalat).
\c drumbun
CREATE EXTENSION IF NOT EXISTS postgis;
SELECT current_database() AS baza, postgis_lib_version() AS postgis,
       pg_get_userbyid(datdba) AS proprietar
FROM pg_database WHERE datname = current_database();

\c drumbun_test
CREATE EXTENSION IF NOT EXISTS postgis;
SELECT current_database() AS baza, postgis_lib_version() AS postgis,
       pg_get_userbyid(datdba) AS proprietar
FROM pg_database WHERE datname = current_database();
