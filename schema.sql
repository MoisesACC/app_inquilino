-- ============================================================================
-- SISTEMA DE GESTION DE ALQUILER DE CUARTOS (PERU)
-- ARQUITECTURA POSTGRESQL + RLS + OWASP STORAGE
-- ============================================================================

-- 1. EXTENSIONES REQUERIDAS
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 2. TABLA DE PERFILES (Vinculada a auth.users de Supabase)
CREATE TABLE IF NOT EXISTS public.perfiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT NOT NULL,
    nombre_completo TEXT,
    telefono TEXT,
    dni TEXT,
    rol TEXT NOT NULL DEFAULT 'INQUILINO' CHECK (rol IN ('ADMIN', 'INQUILINO')),
    onboarding_completado BOOLEAN NOT NULL DEFAULT FALSE,
    onboarding_completado_at TIMESTAMPTZ,
    debe_cambiar_contrasena BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.perfiles ADD COLUMN IF NOT EXISTS onboarding_completado BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE public.perfiles ADD COLUMN IF NOT EXISTS onboarding_completado_at TIMESTAMPTZ;
ALTER TABLE public.perfiles ADD COLUMN IF NOT EXISTS debe_cambiar_contrasena BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.perfiles ENABLE ROW LEVEL SECURITY;

-- 3. FUNCION HELPER DE SEGURIDAD (Evita recursion en politicas RLS)
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.perfiles
    WHERE id = (SELECT auth.uid())
      AND rol = 'ADMIN'
  );
$$;

-- 4. TABLA DE CUARTOS
CREATE TABLE IF NOT EXISTS public.cuartos (
    id SERIAL PRIMARY KEY,
    numero TEXT NOT NULL UNIQUE,
    piso INTEGER NOT NULL DEFAULT 1,
    precio_base NUMERIC(10,2) NOT NULL,
    estado TEXT NOT NULL DEFAULT 'DISPONIBLE' CHECK (estado IN ('DISPONIBLE', 'OCUPADO', 'MANTENIMIENTO')),
    descripcion TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.cuartos ENABLE ROW LEVEL SECURITY;

-- Carga inicial de las 5 habitaciones
INSERT INTO public.cuartos (numero, piso, precio_base, estado, descripcion) VALUES
('Cuarto 1', 1, 400.00, 'DISPONIBLE', 'Habitacion individual piso 1, ventana a pasillo interno.'),
('Cuarto 2', 1, 400.00, 'DISPONIBLE', 'Habitacion individual piso 1, ventilacion directa.'),
('Cuarto 3', 2, 450.00, 'DISPONIBLE', 'Habitacion amplia piso 2, excelente iluminacion natural.'),
('Cuarto 4', 2, 450.00, 'DISPONIBLE', 'Habitacion piso 2, piso de ceramico y closet basico.'),
('Cuarto 5', 2, 500.00, 'DISPONIBLE', 'Habitacion principal piso 2, mayor metraje y bano privado.')
ON CONFLICT (numero) DO NOTHING;

-- 5. TABLA DE CONTRATOS (Terminos legales, reglas y tarifas)
CREATE TABLE IF NOT EXISTS public.contratos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    cuarto_id INTEGER NOT NULL REFERENCES public.cuartos(id) ON DELETE RESTRICT,
    inquilino_id UUID NOT NULL REFERENCES public.perfiles(id) ON DELETE RESTRICT,
    fecha_inicio DATE NOT NULL,
    fecha_fin DATE,
    dia_corte INTEGER NOT NULL DEFAULT 1 CHECK (dia_corte BETWEEN 1 AND 31),
    monto_alquiler NUMERIC(10,2) NOT NULL,
    monto_garantia NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    incluye_cable BOOLEAN NOT NULL DEFAULT FALSE,
    monto_cable NUMERIC(10,2) NOT NULL DEFAULT 20.00,
    mes_adelantado_inicial BOOLEAN NOT NULL DEFAULT TRUE,
    estado TEXT NOT NULL DEFAULT 'ACTIVO' CHECK (estado IN ('ACTIVO', 'FINALIZADO', 'CANCELADO')),
    reglas_aceptadas BOOLEAN NOT NULL DEFAULT FALSE,
    fecha_aceptacion_reglas TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.contratos ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.contratos ALTER COLUMN monto_cable SET DEFAULT 20.00;

-- Restricciones de integridad en contratos
ALTER TABLE public.contratos DROP CONSTRAINT IF EXISTS chk_contratos_fechas;
ALTER TABLE public.contratos ADD CONSTRAINT chk_contratos_fechas
    CHECK (fecha_fin IS NULL OR fecha_fin >= fecha_inicio);

ALTER TABLE public.contratos DROP CONSTRAINT IF EXISTS chk_contratos_montos;
ALTER TABLE public.contratos ADD CONSTRAINT chk_contratos_montos
    CHECK (monto_alquiler > 0 AND monto_garantia >= 0 AND monto_cable >= 0);

-- Impide mas de un contrato ACTIVO simultaneo en la misma habitacion
CREATE UNIQUE INDEX IF NOT EXISTS uq_contratos_cuarto_activo
    ON public.contratos (cuarto_id)
    WHERE estado = 'ACTIVO';

-- 6. TABLA DE PAGOS (Mensualidades, Yape y Efectivo)
CREATE TABLE IF NOT EXISTS public.pagos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    contrato_id UUID NOT NULL REFERENCES public.contratos(id) ON DELETE CASCADE,
    inquilino_id UUID NOT NULL REFERENCES public.perfiles(id) ON DELETE RESTRICT,
    periodo TEXT NOT NULL, -- Formato estandar 'YYYY-MM'
    monto_base NUMERIC(10,2) NOT NULL,
    monto_cable NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    monto_total NUMERIC(10,2) NOT NULL,
    metodo_pago TEXT NOT NULL CHECK (metodo_pago IN ('EFECTIVO', 'YAPE')),
    estado TEXT NOT NULL DEFAULT 'PENDIENTE' CHECK (estado IN ('PENDIENTE', 'EN_REVISION', 'APROBADO', 'RECHAZADO')),
    comprobante_url TEXT,
    fecha_pago DATE,
    fecha_revision TIMESTAMPTZ,
    observaciones TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.pagos ENABLE ROW LEVEL SECURITY;

-- Restricciones de integridad en pagos
ALTER TABLE public.pagos DROP CONSTRAINT IF EXISTS chk_pagos_periodo_formato;
ALTER TABLE public.pagos ADD CONSTRAINT chk_pagos_periodo_formato
    CHECK (periodo ~ '^\d{4}-(0[1-9]|1[0-2])$');

ALTER TABLE public.pagos DROP CONSTRAINT IF EXISTS chk_pagos_montos;
ALTER TABLE public.pagos ADD CONSTRAINT chk_pagos_montos
    CHECK (monto_base >= 0 AND monto_cable >= 0 AND monto_total = monto_base + monto_cable);

-- 7. TABLA DE INCIDENCIAS (Averias y mantenimiento)
CREATE TABLE IF NOT EXISTS public.incidencias (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    cuarto_id INTEGER NOT NULL REFERENCES public.cuartos(id) ON DELETE RESTRICT,
    inquilino_id UUID NOT NULL REFERENCES public.perfiles(id) ON DELETE RESTRICT,
    titulo TEXT NOT NULL,
    descripcion TEXT NOT NULL,
    foto_url TEXT,
    estado TEXT NOT NULL DEFAULT 'REPORTADO' CHECK (estado IN ('REPORTADO', 'EN_PROCESO', 'SOLUCIONADO')),
    fecha_reporte TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    fecha_solucion TIMESTAMPTZ,
    notas_admin TEXT
);

ALTER TABLE public.incidencias ENABLE ROW LEVEL SECURITY;

-- 8. TABLA DE HEALTH CHECK (Monitoreo para Cron-job.org)
CREATE TABLE IF NOT EXISTS public.health_check (
    id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    status TEXT NOT NULL DEFAULT 'ok',
    checked_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.health_check ENABLE ROW LEVEL SECURITY;

INSERT INTO public.health_check (id, status)
VALUES (1, 'ok')
ON CONFLICT (id) DO NOTHING;

-- 9. TABLA DE GASTOS DEL INMUEBLE Y AUTOVALUO ANUAL (Solo Administrador)
CREATE TABLE IF NOT EXISTS public.gastos_inmueble (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    anio INTEGER NOT NULL CHECK (anio BETWEEN 2020 AND 2100),
    categoria TEXT NOT NULL DEFAULT 'AUTOVALUO' CHECK (categoria IN ('AUTOVALUO', 'SERVICIOS', 'MANTENIMIENTO', 'OTRO')),
    concepto TEXT NOT NULL,
    monto NUMERIC(10,2) NOT NULL CHECK (monto >= 0),
    estado TEXT NOT NULL DEFAULT 'PENDIENTE' CHECK (estado IN ('PENDIENTE', 'PAGADO')),
    fecha_vencimiento DATE,
    fecha_pago DATE,
    notas TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.gastos_inmueble ENABLE ROW LEVEL SECURITY;

-- 10. TABLAS DE SERVICIOS DEL PREDIO (Plantilla fija + Historial mensual, solo ADMIN)
CREATE TABLE IF NOT EXISTS public.servicios_config (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nombre TEXT NOT NULL,
    tipo TEXT NOT NULL DEFAULT 'OTRO' CHECK (tipo IN ('LUZ', 'AGUA', 'GAS', 'INTERNET', 'CABLE', 'OTRO')),
    codigo_servicio TEXT,
    es_monto_fijo BOOLEAN NOT NULL DEFAULT FALSE,
    monto_habitual NUMERIC(10,2) NOT NULL DEFAULT 0.00 CHECK (monto_habitual >= 0),
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.servicios_config ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.servicios_mensuales (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    servicio_id UUID NOT NULL REFERENCES public.servicios_config(id) ON DELETE CASCADE,
    periodo TEXT NOT NULL CHECK (periodo ~ '^\d{4}-(0[1-9]|1[0-2])$'),
    monto NUMERIC(10,2) NOT NULL DEFAULT 0.00 CHECK (monto >= 0),
    estado TEXT NOT NULL DEFAULT 'PENDIENTE' CHECK (estado IN ('PENDIENTE', 'PAGADO')),
    fecha_pago DATE,
    notas TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    UNIQUE (servicio_id, periodo)
);

ALTER TABLE public.servicios_mensuales ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- DISPARADORES (TRIGGERS)
-- ============================================================================

-- Disparador para crear el perfil tras el registro de usuario
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    INSERT INTO public.perfiles (id, email, nombre_completo, rol)
    VALUES (
        NEW.id,
        NEW.email,
        COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name', split_part(NEW.email, '@', 1)),
        'INQUILINO'
    )
    ON CONFLICT (id) DO NOTHING;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Actualizacion automatica del estado del cuarto al crear contrato activo
CREATE OR REPLACE FUNCTION public.actualizar_estado_cuarto()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF (TG_OP = 'INSERT' OR TG_OP = 'UPDATE') THEN
        IF NEW.estado = 'ACTIVO' THEN
            UPDATE public.cuartos SET estado = 'OCUPADO' WHERE id = NEW.cuarto_id;
        ELSIF NEW.estado IN ('FINALIZADO', 'CANCELADO') THEN
            UPDATE public.cuartos SET estado = 'DISPONIBLE' WHERE id = NEW.cuarto_id;
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tr_actualizar_estado_cuarto ON public.contratos;
CREATE TRIGGER tr_actualizar_estado_cuarto
    AFTER INSERT OR UPDATE ON public.contratos
    FOR EACH ROW EXECUTE FUNCTION public.actualizar_estado_cuarto();

-- Validacion de cruce de fechas entre contratos de una misma habitacion
CREATE OR REPLACE FUNCTION public.validar_cruce_fechas_contrato()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NEW.estado IN ('ACTIVO', 'FINALIZADO') THEN
        IF EXISTS (
            SELECT 1
            FROM public.contratos c
            WHERE c.cuarto_id = NEW.cuarto_id
              AND c.id <> COALESCE(NEW.id, '00000000-0000-0000-0000-000000000000'::uuid)
              AND c.estado IN ('ACTIVO', 'FINALIZADO')
              AND daterange(c.fecha_inicio, COALESCE(c.fecha_fin, 'infinity'::date), '[]')
                  && daterange(NEW.fecha_inicio, COALESCE(NEW.fecha_fin, 'infinity'::date), '[]')
        ) THEN
            RAISE EXCEPTION 'Cruce de fechas: la habitacion ya tiene un contrato registrado en ese rango de fechas.';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tr_validar_cruce_fechas_contrato ON public.contratos;
CREATE TRIGGER tr_validar_cruce_fechas_contrato
    BEFORE INSERT OR UPDATE ON public.contratos
    FOR EACH ROW EXECUTE FUNCTION public.validar_cruce_fechas_contrato();

-- Validacion server-side de montos, propiedad de comprobante y no duplicidad en pagos
CREATE OR REPLACE FUNCTION public.validar_integridad_pago()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_contrato RECORD;
BEGIN
    IF TG_OP = 'INSERT'
       AND (SELECT auth.uid()) IS NOT NULL
       AND NOT public.is_admin() THEN
        SELECT c.monto_alquiler, c.incluye_cable, c.monto_cable
        INTO v_contrato
        FROM public.contratos c
        WHERE c.id = NEW.contrato_id
          AND c.inquilino_id = (SELECT auth.uid())
          AND c.estado = 'ACTIVO';

        IF NOT FOUND THEN
            RAISE EXCEPTION 'No se encontro un contrato activo asociado al usuario para registrar el pago.';
        END IF;

        IF NEW.comprobante_url IS NULL
           OR NEW.comprobante_url NOT LIKE (SELECT auth.uid())::text || '/%' THEN
            RAISE EXCEPTION 'La ruta del comprobante no es valida para el usuario autenticado.';
        END IF;

        NEW.monto_base := v_contrato.monto_alquiler;
        NEW.monto_cable := CASE WHEN v_contrato.incluye_cable THEN v_contrato.monto_cable ELSE 0.00 END;
        NEW.monto_total := NEW.monto_base + NEW.monto_cable;
    END IF;

    IF NEW.estado IN ('APROBADO', 'EN_REVISION')
       AND (
           TG_OP = 'INSERT'
           OR NEW.estado IS DISTINCT FROM OLD.estado
           OR NEW.contrato_id IS DISTINCT FROM OLD.contrato_id
           OR NEW.periodo IS DISTINCT FROM OLD.periodo
       ) THEN
        IF EXISTS (
            SELECT 1
            FROM public.pagos p
            WHERE p.contrato_id = NEW.contrato_id
              AND p.periodo = NEW.periodo
              AND p.id <> COALESCE(NEW.id, '00000000-0000-0000-0000-000000000000'::uuid)
              AND p.estado IN ('APROBADO', 'EN_REVISION')
        ) THEN
            RAISE EXCEPTION 'Ya existe un pago aprobado o en revision para este periodo.';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tr_validar_integridad_pago ON public.pagos;
CREATE TRIGGER tr_validar_integridad_pago
    BEFORE INSERT OR UPDATE ON public.pagos
    FOR EACH ROW EXECUTE FUNCTION public.validar_integridad_pago();

-- Limpia recibo PENDIENTE huerfano (sin comprobante) cuando se aprueba un pago del mismo periodo
CREATE OR REPLACE FUNCTION public.limpiar_pendiente_al_aprobar_pago()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NEW.estado = 'APROBADO' THEN
        DELETE FROM public.pagos p
        WHERE p.contrato_id = NEW.contrato_id
          AND p.periodo = NEW.periodo
          AND p.id <> NEW.id
          AND p.estado = 'PENDIENTE'
          AND p.comprobante_url IS NULL;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tr_limpiar_pendiente_al_aprobar_pago ON public.pagos;
CREATE TRIGGER tr_limpiar_pendiente_al_aprobar_pago
    AFTER INSERT OR UPDATE OF estado ON public.pagos
    FOR EACH ROW EXECUTE FUNCTION public.limpiar_pendiente_al_aprobar_pago();

-- ============================================================================
-- POLITICAS DE SEGURIDAD ROW LEVEL SECURITY (RLS)
-- Todos los evaluadores auth.uid() envueltos en (SELECT auth.uid()) para rendimiento
-- ============================================================================

-- Trigger de proteccion de rol: impide escalacion de privilegios a ADMIN
CREATE OR REPLACE FUNCTION public.proteger_rol_perfil()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF (NEW.rol IS DISTINCT FROM OLD.rol)
       AND ((SELECT auth.uid()) IS NOT NULL)
       AND (NOT public.is_admin()) THEN
        RAISE EXCEPTION 'Operacion denegada: no tiene permisos para modificar el rol.';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tr_proteger_rol_perfil ON public.perfiles;
CREATE TRIGGER tr_proteger_rol_perfil
    BEFORE UPDATE ON public.perfiles
    FOR EACH ROW EXECUTE FUNCTION public.proteger_rol_perfil();

-- Funcion RPC segura para que el inquilino acepte las normas sin poder alterar montos ni estado
CREATE OR REPLACE FUNCTION public.aceptar_reglas_contrato(p_contrato_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    UPDATE public.contratos
    SET reglas_aceptadas = TRUE,
        fecha_aceptacion_reglas = COALESCE(fecha_aceptacion_reglas, now()),
        updated_at = now()
    WHERE id = p_contrato_id
      AND inquilino_id = (SELECT auth.uid())
      AND estado = 'ACTIVO';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'No se encontro un contrato activo asociado al usuario.';
    END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.aceptar_reglas_contrato(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.aceptar_reglas_contrato(UUID) TO authenticated;

-- Funcion RPC para que el ADMIN asigne una contrasena temporal a un inquilino
CREATE OR REPLACE FUNCTION public.admin_reset_password_temporal(
    p_usuario_id UUID,
    p_password_temporal TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_clean_password TEXT := trim(COALESCE(p_password_temporal, ''));
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Operacion denegada: solo el administrador puede asignar claves temporales.';
    END IF;

    IF char_length(v_clean_password) < 6 THEN
        RAISE EXCEPTION 'La contrasena temporal debe tener al menos 6 caracteres.';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.perfiles
        WHERE id = p_usuario_id
          AND rol = 'INQUILINO'
    ) THEN
        RAISE EXCEPTION 'Solo se puede asignar clave temporal a cuentas con rol INQUILINO.';
    END IF;

    UPDATE auth.users
    SET encrypted_password = extensions.crypt(v_clean_password, extensions.gen_salt('bf')),
        email_confirmed_at = COALESCE(email_confirmed_at, now()),
        updated_at = now()
    WHERE id = p_usuario_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'No se encontro la cuenta de autenticacion del inquilino.';
    END IF;

    UPDATE public.perfiles
    SET debe_cambiar_contrasena = TRUE,
        updated_at = now()
    WHERE id = p_usuario_id;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_reset_password_temporal(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_reset_password_temporal(UUID, TEXT) TO authenticated;

-- Funcion RPC para que el ADMIN cree nuevas cuentas (INQUILINO o ADMIN familiar)
CREATE OR REPLACE FUNCTION public.admin_crear_usuario(
    p_email TEXT,
    p_password TEXT,
    p_nombre_completo TEXT,
    p_rol TEXT DEFAULT 'INQUILINO',
    p_telefono TEXT DEFAULT NULL,
    p_dni TEXT DEFAULT NULL,
    p_debe_cambiar_contrasena BOOLEAN DEFAULT TRUE
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_email TEXT := lower(trim(COALESCE(p_email, '')));
    v_password TEXT := trim(COALESCE(p_password, ''));
    v_nombre TEXT := trim(COALESCE(p_nombre_completo, ''));
    v_rol TEXT := upper(trim(COALESCE(p_rol, 'INQUILINO')));
    v_new_id UUID := gen_random_uuid();
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Operacion denegada: solo el administrador puede crear cuentas.';
    END IF;

    IF v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
        RAISE EXCEPTION 'Ingrese un correo electronico con formato valido.';
    END IF;

    IF char_length(v_password) < 6 THEN
        RAISE EXCEPTION 'La contrasena debe tener al menos 6 caracteres.';
    END IF;

    IF char_length(v_nombre) < 2 THEN
        RAISE EXCEPTION 'Ingrese el nombre completo del usuario.';
    END IF;

    IF v_rol NOT IN ('ADMIN', 'INQUILINO') THEN
        RAISE EXCEPTION 'Rol no valido. Debe ser ADMIN o INQUILINO.';
    END IF;

    IF EXISTS (SELECT 1 FROM auth.users WHERE lower(email) = v_email) THEN
        RAISE EXCEPTION 'Ya existe una cuenta registrada con ese correo electronico.';
    END IF;

    INSERT INTO auth.users (
        instance_id,
        id,
        aud,
        role,
        email,
        encrypted_password,
        email_confirmed_at,
        raw_app_meta_data,
        raw_user_meta_data,
        confirmation_token,
        recovery_token,
        email_change_token_new,
        email_change,
        created_at,
        updated_at
    ) VALUES (
        '00000000-0000-0000-0000-000000000000'::uuid,
        v_new_id,
        'authenticated',
        'authenticated',
        v_email,
        extensions.crypt(v_password, extensions.gen_salt('bf')),
        now(),
        '{"provider":"email","providers":["email"]}'::jsonb,
        jsonb_build_object('full_name', v_nombre),
        '',
        '',
        '',
        '',
        now(),
        now()
    );

    INSERT INTO auth.identities (
        id,
        user_id,
        provider_id,
        identity_data,
        provider,
        last_sign_in_at,
        created_at,
        updated_at
    ) VALUES (
        gen_random_uuid(),
        v_new_id,
        v_new_id::text,
        jsonb_build_object(
            'sub', v_new_id::text,
            'email', v_email,
            'email_verified', true,
            'phone_verified', false
        ),
        'email',
        now(),
        now(),
        now()
    );

    UPDATE public.perfiles
    SET nombre_completo = v_nombre,
        telefono = NULLIF(trim(COALESCE(p_telefono, '')), ''),
        dni = NULLIF(trim(COALESCE(p_dni, '')), ''),
        rol = v_rol,
        debe_cambiar_contrasena = COALESCE(p_debe_cambiar_contrasena, TRUE),
        updated_at = now()
    WHERE id = v_new_id;

    RETURN v_new_id;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_crear_usuario(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_crear_usuario(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN) TO authenticated;

-- Politicas para PERFILES
DROP POLICY IF EXISTS "perfiles_select_propio_o_admin" ON public.perfiles;
CREATE POLICY "perfiles_select_propio_o_admin"
    ON public.perfiles FOR SELECT
    USING (
        id = (SELECT auth.uid()) 
        OR public.is_admin()
    );

DROP POLICY IF EXISTS "perfiles_update_propio_o_admin" ON public.perfiles;
CREATE POLICY "perfiles_update_propio_o_admin"
    ON public.perfiles FOR UPDATE
    USING (
        id = (SELECT auth.uid()) 
        OR public.is_admin()
    )
    WITH CHECK (
        id = (SELECT auth.uid())
        OR public.is_admin()
    );

-- Politicas para CUARTOS
DROP POLICY IF EXISTS "cuartos_select_publico_autenticado" ON public.cuartos;
CREATE POLICY "cuartos_select_publico_autenticado"
    ON public.cuartos FOR SELECT
    TO authenticated
    USING (true);

DROP POLICY IF EXISTS "cuartos_all_admin" ON public.cuartos;
CREATE POLICY "cuartos_all_admin"
    ON public.cuartos FOR ALL
    USING (public.is_admin())
    WITH CHECK (public.is_admin());

-- Politicas para CONTRATOS (solo ADMIN puede modificar contratos; inquilino usa RPC)
DROP POLICY IF EXISTS "contratos_select_inquilino_o_admin" ON public.contratos;
CREATE POLICY "contratos_select_inquilino_o_admin"
    ON public.contratos FOR SELECT
    USING (
        inquilino_id = (SELECT auth.uid()) 
        OR public.is_admin()
    );

DROP POLICY IF EXISTS "contratos_insert_update_admin" ON public.contratos;
CREATE POLICY "contratos_insert_update_admin"
    ON public.contratos FOR ALL
    USING (public.is_admin())
    WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "contratos_update_aceptar_reglas" ON public.contratos;

-- Politicas para PAGOS (inquilino solo puede insertar comprobante YAPE EN_REVISION; nunca UPDATE)
DROP POLICY IF EXISTS "pagos_select_inquilino_o_admin" ON public.pagos;
CREATE POLICY "pagos_select_inquilino_o_admin"
    ON public.pagos FOR SELECT
    USING (
        inquilino_id = (SELECT auth.uid()) 
        OR public.is_admin()
    );

DROP POLICY IF EXISTS "pagos_insert_inquilino_o_admin" ON public.pagos;
CREATE POLICY "pagos_insert_inquilino_o_admin"
    ON public.pagos FOR INSERT
    WITH CHECK (
        public.is_admin()
        OR (
            inquilino_id = (SELECT auth.uid())
            AND estado = 'EN_REVISION'
            AND metodo_pago = 'YAPE'
            AND fecha_revision IS NULL
            AND EXISTS (
                SELECT 1
                FROM public.contratos c
                WHERE c.id = pagos.contrato_id
                  AND c.inquilino_id = (SELECT auth.uid())
                  AND c.estado = 'ACTIVO'
            )
        )
    );

DROP POLICY IF EXISTS "pagos_update_inquilino_o_admin" ON public.pagos;
DROP POLICY IF EXISTS "pagos_update_admin" ON public.pagos;
CREATE POLICY "pagos_update_admin"
    ON public.pagos FOR UPDATE
    USING (public.is_admin())
    WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "pagos_delete_admin" ON public.pagos;
CREATE POLICY "pagos_delete_admin"
    ON public.pagos FOR DELETE
    USING (public.is_admin());

-- Politicas para INCIDENCIAS (inquilino solo reporta en su propio cuarto con estado REPORTADO)
DROP POLICY IF EXISTS "incidencias_select_inquilino_o_admin" ON public.incidencias;
CREATE POLICY "incidencias_select_inquilino_o_admin"
    ON public.incidencias FOR SELECT
    USING (
        inquilino_id = (SELECT auth.uid()) 
        OR public.is_admin()
    );

DROP POLICY IF EXISTS "incidencias_insert_inquilino_o_admin" ON public.incidencias;
CREATE POLICY "incidencias_insert_inquilino_o_admin"
    ON public.incidencias FOR INSERT
    WITH CHECK (
        public.is_admin()
        OR (
            inquilino_id = (SELECT auth.uid())
            AND estado = 'REPORTADO'
            AND fecha_solucion IS NULL
            AND notas_admin IS NULL
            AND (foto_url IS NULL OR foto_url LIKE (SELECT auth.uid())::text || '/%')
            AND EXISTS (
                SELECT 1
                FROM public.contratos c
                WHERE c.cuarto_id = incidencias.cuarto_id
                  AND c.inquilino_id = (SELECT auth.uid())
                  AND c.estado = 'ACTIVO'
            )
        )
    );

DROP POLICY IF EXISTS "incidencias_update_admin" ON public.incidencias;
CREATE POLICY "incidencias_update_admin"
    ON public.incidencias FOR UPDATE
    USING (public.is_admin())
    WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "incidencias_delete_admin" ON public.incidencias;
CREATE POLICY "incidencias_delete_admin"
    ON public.incidencias FOR DELETE
    USING (public.is_admin());

-- Politicas para HEALTH_CHECK (Lectura publica para monitoreo)
DROP POLICY IF EXISTS "health_check_select_public" ON public.health_check;
CREATE POLICY "health_check_select_public"
    ON public.health_check FOR SELECT
    USING (true);

-- Politicas para GASTOS_INMUEBLE (Acceso exclusivo del Administrador)
DROP POLICY IF EXISTS "gastos_inmueble_all_admin" ON public.gastos_inmueble;
CREATE POLICY "gastos_inmueble_all_admin"
    ON public.gastos_inmueble FOR ALL
    USING (public.is_admin())
    WITH CHECK (public.is_admin());

-- Politicas para SERVICIOS_CONFIG y SERVICIOS_MENSUALES (Acceso exclusivo del Administrador)
DROP POLICY IF EXISTS "servicios_config_all_admin" ON public.servicios_config;
CREATE POLICY "servicios_config_all_admin"
    ON public.servicios_config FOR ALL
    USING (public.is_admin())
    WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "servicios_mensuales_all_admin" ON public.servicios_mensuales;
CREATE POLICY "servicios_mensuales_all_admin"
    ON public.servicios_mensuales FOR ALL
    USING (public.is_admin())
    WITH CHECK (public.is_admin());

-- ============================================================================
-- STORAGE: CREACION Y RESTRICCION DE BUCKETS (OWASP)
-- Limite de 524288 bytes (500KB) y extensiones estrictas de imagen
-- ============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES 
    (
        'comprobantes-yape', 
        'comprobantes-yape', 
        false, 
        2097152, 
        ARRAY['image/webp', 'image/jpeg', 'image/png']
    ),
    (
        'fotos-incidencias', 
        'fotos-incidencias', 
        false, 
        2097152, 
        ARRAY['image/webp', 'image/jpeg', 'image/png']
    )
ON CONFLICT (id) DO UPDATE SET
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types,
    public = EXCLUDED.public;

-- Politicas de Storage para COMPROBANTES-YAPE
DROP POLICY IF EXISTS "comprobantes_insert_propia_carpeta" ON storage.objects;
CREATE POLICY "comprobantes_insert_propia_carpeta"
    ON storage.objects FOR INSERT
    TO authenticated
    WITH CHECK (
        bucket_id = 'comprobantes-yape' 
        AND (
            (storage.foldername(name))[1] = (SELECT auth.uid())::text
            OR public.is_admin()
        )
    );

DROP POLICY IF EXISTS "comprobantes_select_propia_carpeta_o_admin" ON storage.objects;
CREATE POLICY "comprobantes_select_propia_carpeta_o_admin"
    ON storage.objects FOR SELECT
    TO authenticated
    USING (
        bucket_id = 'comprobantes-yape' 
        AND (
            (storage.foldername(name))[1] = (SELECT auth.uid())::text
            OR public.is_admin()
        )
    );

-- Politicas de Storage para FOTOS-INCIDENCIAS
DROP POLICY IF EXISTS "incidencias_insert_propia_carpeta" ON storage.objects;
CREATE POLICY "incidencias_insert_propia_carpeta"
    ON storage.objects FOR INSERT
    TO authenticated
    WITH CHECK (
        bucket_id = 'fotos-incidencias' 
        AND (
            (storage.foldername(name))[1] = (SELECT auth.uid())::text
            OR public.is_admin()
        )
    );

DROP POLICY IF EXISTS "incidencias_select_propia_carpeta_o_admin" ON storage.objects;
CREATE POLICY "incidencias_select_propia_carpeta_o_admin"
    ON storage.objects FOR SELECT
    TO authenticated
    USING (
        bucket_id = 'fotos-incidencias' 
        AND (
            (storage.foldername(name))[1] = (SELECT auth.uid())::text
            OR public.is_admin()
        )
    );

-- ============================================================================
-- INDICES DE RENDIMIENTO (RLS, JOINS Y ORDENAMIENTOS FRECUENTES)
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_perfiles_rol
    ON public.perfiles (rol);

CREATE INDEX IF NOT EXISTS idx_contratos_cuarto_estado
    ON public.contratos (cuarto_id, estado);

CREATE INDEX IF NOT EXISTS idx_contratos_inquilino_estado
    ON public.contratos (inquilino_id, estado);

CREATE INDEX IF NOT EXISTS idx_pagos_contrato_periodo
    ON public.pagos (contrato_id, periodo);

CREATE INDEX IF NOT EXISTS idx_pagos_inquilino_created
    ON public.pagos (inquilino_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_pagos_estado_created
    ON public.pagos (estado, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_incidencias_estado_fecha
    ON public.incidencias (estado, fecha_reporte DESC);

CREATE INDEX IF NOT EXISTS idx_incidencias_inquilino_fecha
    ON public.incidencias (inquilino_id, fecha_reporte DESC);

CREATE INDEX IF NOT EXISTS idx_gastos_inmueble_anio_cat
    ON public.gastos_inmueble (anio DESC, categoria);

CREATE INDEX IF NOT EXISTS idx_servicios_mensuales_periodo
    ON public.servicios_mensuales (periodo DESC, estado);
