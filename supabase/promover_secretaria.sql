-- Promove usuários ao perfil Secretaria (ADMIN)
UPDATE public.perfis_usuarios
SET role = 'ADMIN'
WHERE lower(email) IN ('rogerio.bordenalli@gmail.com', 'mayra.schin13@gmail.com');

-- Conferência
SELECT email, nome, role FROM public.perfis_usuarios
WHERE lower(email) IN ('rogerio.bordenalli@gmail.com', 'mayra.schin13@gmail.com');
