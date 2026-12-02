<template>
  <v-form class="app-form" @submit.prevent="app === 'new' ? createApp() : updateApp()">
    <v-overlay v-model="loading" class="align-center justify-center">
      <v-progress-circular
        color="primary"
        indeterminate
        size="64"
      ></v-progress-circular>
    </v-overlay>
    <v-container class="app-form-page">
      <Breadcrumbs :items="breadcrumbItems"></Breadcrumbs>
      <header class="app-form-header">
        <div class="app-form-header__icon" aria-hidden="true">
          <v-icon
            size="30"
            color="primary"
          >{{ deploymentstrategy == 'git' ? 'mdi-source-branch' : 'mdi-docker' }}</v-icon>
        </div>
        <div class="app-form-header__copy">
          <h1 v-if="app == 'new'" class="uct-h1">
            {{ $t("app.form.createNewApp", { pipeline: pipeline }) }}
          </h1>
          <h1 v-if="app != 'new'" class="uct-h1">
            {{ $t("app.form.editApp", { app: app, pipeline: pipeline }) }}
          </h1>
          <v-chip
            class="app-form-header__phase"
            color="primary"
            prepend-icon="mdi-layers-outline"
            size="small"
            variant="tonal"
          >
            {{ phase }}
          </v-chip>
        </div>
      </header>

      <v-alert
        v-if="app === 'new' && $route.query.template != undefined"
        class="app-template-warning"
        type="warning"
        variant="tonal"
      >
        {{ $t("app.form.warning") }}
      </v-alert>

      <v-alert v-if="loadError" type="error" variant="tonal">
        {{ $t("app.form.loadError") }}
        <template #append>
          <v-btn variant="text" @click="loadApp">{{ $t("global.retry") }}</v-btn>
        </template>
      </v-alert>

      <v-card
        class="uct-card app-basics-card"
        color="cardBackground"
        elevation="0"
      >
        <v-card-text class="app-basics-card__body">
          <v-row class="app-primary-fields">
            <v-col cols="12" md="6">
              <ValidationField as="v-text-field" :validation="validation.field('name')"
                v-model="name"
                :counter="60"
                :disabled="app != 'new'"
                :label="$t('app.form.appName')"
                v-on:input="changeName(name)"
                required
              ></ValidationField>
            </v-col>
            <v-col cols="12" md="6">
              <ValidationField as="v-text-field" :validation="validation.field('port')"
                v-model="containerPort"
                :label="$t('app.form.containerPort')"
              ></ValidationField>
            </v-col>
          </v-row>

          <div class="app-domains">
            <v-row
              v-for="(host, index) in ingress.hosts"
              :key="index"
              class="app-domain-row"
              align="center"
            >
              <v-col cols="12" sm="7" md="8">
                <ValidationField as="v-text-field" :validation="validation.field('host-' + validationRowId(host))"
                  v-model="host.host"
                  :counter="60"
                  :label="$t('app.form.domain')"
                  required
                ></ValidationField>
              </v-col>
              <v-col cols="8" sm="3" md="3" class="app-domain-row__ssl">
                <v-switch
                  v-model="sslIndex[index]"
                  label="SSL"
                  color="primary"
                  hide-details
                ></v-switch>
              </v-col>
              <v-col cols="4" sm="2" md="1" class="app-domain-row__remove">
                <v-btn
                  v-if="index > 0"
                  class="app-icon-action"
                  color="primary"
                  elevation="0"
                  icon="mdi-minus"
                  variant="tonal"
                  :aria-label="$t('app.form.removeDomain')"
                  :title="$t('app.form.removeDomain')"
                  @click="removeDomainLine(index)"
                ></v-btn>
              </v-col>
            </v-row>

            <v-btn
              class="app-add-domain-action"
              color="primary"
              elevation="0"
              prepend-icon="mdi-plus"
              variant="tonal"
              @click="addDomainLine()"
            >
              {{ $t("app.form.addDomain") }}
            </v-btn>
          </div>

          <div class="app-advanced-toggle">
            <v-switch
              v-model="advanced"
              :label="$t('app.form.advancedAppConfig')"
              color="primary"
              hide-details
              inset
            ></v-switch>
          </div>
        </v-card-text>
      </v-card>

      <v-expansion-panels v-model="panel" class="app-config-panels" multiple>
        <!-- DEPLOYMENT -->
        <v-expansion-panel bg-color="rgb(var(--v-theme-cardBackground))">
          <v-expansion-panel-title
            class="text-uppercase text-caption-2 font-weight-medium"
            color="cardBackground"
            >{{ $t("app.titles.deployment") }}</v-expansion-panel-title
          >
          <v-expansion-panel-text>
            <!-- DEPLOYMENT STRATEGY CONTAINER -->
            <div>
              <v-row>
                <v-col cols="12" md="6">
                  <ValidationField as="v-text-field" :validation="validation.field('image')"
                    v-model="docker.image"
                    :counter="60"
                    :label="$t('app.form.containerImage')"
                    required
                  ></ValidationField>
                </v-col>
              </v-row>
              <v-row>
                <v-col cols="12" md="6">
                  <ValidationField as="v-text-field" :validation="validation.field('tag')"
                    v-model="docker.tag"
                    :counter="60"
                    :label="$t('app.form.tag')"
                    required
                  ></ValidationField>
                </v-col>
              </v-row>
              <v-row v-if="advanced">
                <v-col cols="12" md="6">
                  <v-text-field
                    v-model="docker.command"
                    :counter="60"
                    :label="$t('app.form.command')"
                    required
                    bg-color="secondary"
                  ></v-text-field>
                </v-col>
              </v-row>
            </div>
            <!-- end of deploymentstrategy == docker -->
          </v-expansion-panel-text>
        </v-expansion-panel>

        <!-- BASIC AUTH -->
        <v-expansion-panel
          bg-color="rgb(var(--v-theme-on-surface-variant))"
          :style="advanced ? 'display: block;' : 'display: none;'"
        >
          <v-expansion-panel-title
            class="text-uppercase text-caption-2 font-weight-medium"
            color="secondary"
            >{{ $t("app.titles.basicAuth") }}</v-expansion-panel-title
          >
          <v-expansion-panel-text color="secondary">
            <v-row>
              <v-col cols="12" md="3">
                <v-switch
                  v-model="basicAuth.enabled"
                  :label="$t('app.form.basicAuthEnabled')"
                  color="primary"
                ></v-switch>
              </v-col>
              <v-col cols="12" md="3">
                <ValidationField as="v-text-field" :validation="validation.field('auth-realm')"
                  v-model="basicAuth.realm"
                  :label="$t('app.form.basicAuthRealm')"
                  :counter="60"
                ></ValidationField>
              </v-col>
            </v-row>

            <v-row v-for="(account, index) in basicAuth.accounts" :key="index">
              <v-col cols="12" md="5">
                <ValidationField as="v-text-field" :validation="validation.field('auth-user-' + validationRowId(account))"
                  v-model="account.user"
                  :label="$t('app.form.basicAuthUser')"
                  :counter="60"
                ></ValidationField>
              </v-col>
              <v-col cols="12" md="6">
                <ValidationField as="v-text-field" :validation="validation.field('auth-pass-' + validationRowId(account))"
                  v-model="account.pass"
                  :label="$t('app.form.basicAuthPass')"
                ></ValidationField>
              </v-col>
              <v-col cols="12" md="1">
                <v-btn
                  elevation="2"
                  icon
                  small
                  :aria-label="$t('app.a11y.removeAuthAccount')"
                  @click="removeAuthLine(account.user)"
                >
                  <v-icon dark> mdi-minus </v-icon>
                </v-btn>
              </v-col>
            </v-row>

            <v-row>
              <v-col cols="12">
                <v-btn elevation="2" icon small :aria-label="$t('app.a11y.addAuthAccount')"
                  @click="addAuthLine()">
                  <v-icon dark> mdi-plus </v-icon>
                </v-btn>
              </v-col>
            </v-row>
          </v-expansion-panel-text>
        </v-expansion-panel>

        <!-- SECURITY -->
        <v-expansion-panel
          bg-color="rgb(var(--v-theme-on-surface-variant))"
          :style="advanced ? 'display: block;' : 'display: none;'"
        >
          <v-expansion-panel-title
            class="text-uppercase text-caption-2 font-weight-medium"
            color="secondary"
            >{{ $t("app.titles.security") }}</v-expansion-panel-title
          >
          <v-expansion-panel-text color="secondary">
            <v-row>
              <v-col cols="12" md="6">
                <v-switch
                  v-model="buildpack.run.securityContext.readOnlyRootFilesystem"
                  :label="$t('app.form.readOnlyRootFilesystem')"
                  color="primary"
                ></v-switch>
              </v-col>
            </v-row>

            <v-row>
              <v-col cols="12" md="6">
                <v-switch
                  v-model="
                    buildpack.run.securityContext.allowPrivilegeEscalation
                  "
                  :label="$t('app.form.privilegeEscalation')"
                  color="primary"
                ></v-switch>
              </v-col>
              <v-col cols="12" md="6">
                <v-switch
                  v-model="buildpack.run.securityContext.runAsNonRoot"
                  :label="$t('app.form.runAsNonRoot')"
                  color="primary"
                ></v-switch>
              </v-col>
            </v-row>

            <v-row>
              <v-col cols="12" md="6">
                <ValidationField as="v-text-field" :validation="validation.field('uid')"
                  v-model="buildpack.run.securityContext.runAsUser"
                  :label="$t('app.form.runAsUser')"
                ></ValidationField>
              </v-col>
              <v-col cols="12" md="6">
                <ValidationField as="v-text-field" :validation="validation.field('gid')"
                  v-model="buildpack.run.securityContext.runAsGroup"
                  :label="$t('app.form.runAsGroup')"
                ></ValidationField>
              </v-col>
            </v-row>

            <v-row>
              <v-col cols="12" md="6">
                <v-select
                  v-model="buildpack.run.securityContext.capabilities.add"
                  :items="capabilities"
                  :menu-props="{ maxHeight: '400' }"
                  :label="$t('app.form.capabilitiesAdd')"
                  multiple
                  :hint="$t('app.form.selectOneOrMore')"
                  persistent-hint
                  chips
                  class="capability"
                ></v-select>
              </v-col>
              <v-col cols="12" md="6">
                <v-select
                  v-model="buildpack.run.securityContext.capabilities.drop"
                  :items="capabilities"
                  :menu-props="{ maxHeight: '400' }"
                  :label="$t('app.form.capabilitiesDrop')"
                  multiple
                  :hint="$t('app.form.selectOneOrMore')"
                  persistent-hint
                  chips
                  class="capability"
                ></v-select>
              </v-col>
            </v-row>
          </v-expansion-panel-text>
        </v-expansion-panel>

        <!-- NETWORKING -->
        <v-expansion-panel
          bg-color="rgb(var(--v-theme-on-surface-variant))"
          :style="advanced ? 'display: block;' : 'display: none;'"
        >
          <v-expansion-panel-title
            class="text-uppercase text-caption-2 font-weight-medium"
            color="secondary"
            >{{ $t("app.titles.networking") }}</v-expansion-panel-title
          >
          <v-expansion-panel-text color="secondary">
            <v-row>
              <v-col cols="12" md="6">
                <ValidationField as="v-text-field" :validation="validation.field('whitelist-source-range')"
                  v-model="
                    ingress.annotations[
                      'nginx.ingress.kubernetes.io/whitelist-source-range'
                    ]
                  "
                  :label="$t('app.form.whitelistSourceRange')"
                ></ValidationField>
              </v-col>
              <v-col cols="12" md="6">
                <ValidationField as="v-text-field" :validation="validation.field('denylist-source-range')"
                  v-model="
                    ingress.annotations[
                      'nginx.ingress.kubernetes.io/denylist-source-range'
                    ]
                  "
                  :label="$t('app.form.denylistSourceRange')"
                ></ValidationField>
              </v-col>
            </v-row>

            <v-row>
              <v-col cols="12" md="6">
                <v-switch
                  v-model="
                    ingress.annotations[
                      'nginx.ingress.kubernetes.io/force-ssl-redirect'
                    ]
                  "
                  :label="$t('app.form.forceSSLRedirect')"
                  color="primary"
                  true-value="true"
                  false-value="false"
                  :disabled="ingress.tls && ingress.tls.length > 0"
                ></v-switch>
              </v-col>
              <v-col cols="12" md="6">
                <ValidationField as="v-text-field" :validation="validation.field('proxy-buffer-size')"
                  v-model="
                    ingress.annotations[
                      'nginx.ingress.kubernetes.io/proxy-buffer-size'
                    ]
                  "
                  :label="$t('app.form.proxyBufferSize')"
                ></ValidationField>
              </v-col>
            </v-row>

            <!-- allow setting of ingressClass -->
            <v-row>
              <v-col cols="12" md="6">
                <v-select
                  v-model="ingress.className"
                  :items="ingressClasses"
                  :label="$t('app.form.ingressClassName')"
                ></v-select>
              </v-col>
            </v-row>

            <v-row v-for="(annotation, index) in customIngressAnnotations" :key="index">
              <v-col cols="12" md="5">
                <ValidationField as="v-text-field" :validation="validation.field('ingress-' + validationRowId(annotation))"
                  v-model="annotation.annotation"
                  :label="$t('global.annotation')"
                  :counter="120"
                ></ValidationField>
              </v-col>
              <v-col cols="12" md="6">
                <v-text-field
                  v-model="annotation.value"
                  :label="$t('global.value')"
                ></v-text-field>
              </v-col>
              <v-col cols="12" md="1">
                <v-btn
                  elevation="2"
                  icon
                  small
                  :aria-label="$t('app.a11y.removeIngressAnnotation')"
                  @click="removeCustomIngressAnnotationLine(index)"
                >
                  <v-icon dark> mdi-minus </v-icon>
                </v-btn>
              </v-col>
            </v-row>
            <v-row>
              <v-col cols="12">
                <v-btn elevation="2" icon small :aria-label="$t('app.a11y.addIngressAnnotation')"
                  @click="addCustomIngressAnnotationLine()">
                  <v-icon dark> mdi-plus </v-icon>
                </v-btn>
              </v-col>
            </v-row>
          </v-expansion-panel-text>
        </v-expansion-panel>

        <!-- CORS -->
        <v-expansion-panel
          bg-color="rgb(var(--v-theme-on-surface-variant))"
          :style="advanced ? 'display: block;' : 'display: none;'"
        >
          <v-expansion-panel-title
            class="text-uppercase text-caption-2 font-weight-medium"
            color="secondary"
            >CORS</v-expansion-panel-title
          >
          <v-expansion-panel-text color="secondary">
            <v-row>
              <v-col cols="12" md="12">
                <v-switch
                  v-model="
                    ingress.annotations[
                      'nginx.ingress.kubernetes.io/enable-cors'
                    ]
                  "
                  :label="$t('app.form.corsEnable')"
                  color="primary"
                  false-value="false"
                  true-value="true"
                  inset
                ></v-switch>
              </v-col>
            </v-row>

            <v-row>
              <v-col cols="12" md="4">
                <ValidationField as="v-text-field" :validation="validation.field('cors-allow-origin')"
                  v-model="
                    ingress.annotations[
                      'nginx.ingress.kubernetes.io/cors-allow-origin'
                    ]
                  "
                  :label="$t('app.form.corsAllowOrigin')"
                  :disabled="
                    ingress.annotations[
                      'nginx.ingress.kubernetes.io/enable-cors'
                    ] == 'false'
                  "
                ></ValidationField>
              </v-col>
              <v-col cols="12" md="4">
                <ValidationField as="v-text-field" :validation="validation.field('cors-allow-headers')"
                  v-model="
                    ingress.annotations[
                      'nginx.ingress.kubernetes.io/cors-allow-headers'
                    ]
                  "
                  :label="$t('app.form.corsAllowHeaders')"
                  :disabled="
                    ingress.annotations[
                      'nginx.ingress.kubernetes.io/enable-cors'
                    ] == 'false'
                  "
                ></ValidationField>
              </v-col>
              <v-col cols="12" md="4">
                <ValidationField as="v-text-field" :validation="validation.field('cors-expose-headers')"
                  v-model="
                    ingress.annotations[
                      'nginx.ingress.kubernetes.io/cors-expose-headers'
                    ]
                  "
                  :label="$t('app.form.corsExposeHeaders')"
                  :disabled="
                    ingress.annotations[
                      'nginx.ingress.kubernetes.io/enable-cors'
                    ] == 'false'
                  "
                ></ValidationField>
              </v-col>
            </v-row>

            <v-row>
              <v-col cols="12" md="4">
                <v-switch
                  v-model="
                    ingress.annotations[
                      'nginx.ingress.kubernetes.io/cors-allow-credentials'
                    ]
                  "
                  :label="$t('app.form.corsAllowCredentials')"
                  color="primary"
                  false-value="false"
                  true-value="true"
                  :disabled="
                    ingress.annotations[
                      'nginx.ingress.kubernetes.io/enable-cors'
                    ] == 'false'
                  "
                ></v-switch>
              </v-col>
              <v-col cols="12" md="4">
                <ValidationField as="v-text-field" :validation="validation.field('cors-max-age')"
                  v-model="
                    ingress.annotations[
                      'nginx.ingress.kubernetes.io/cors-max-age'
                    ]
                  "
                  :label="$t('app.form.corsMaxAge')"
                  :disabled="
                    ingress.annotations[
                      'nginx.ingress.kubernetes.io/enable-cors'
                    ] == 'false'
                  "
                ></ValidationField>
              </v-col>
              <v-col cols="12" md="4">
                <ValidationField as="v-text-field" :validation="validation.field('cors-allow-methods')"
                  v-model="
                    ingress.annotations[
                      'nginx.ingress.kubernetes.io/cors-allow-methods'
                    ]
                  "
                  :label="$t('app.form.corsAllowMethods')"
                  :disabled="
                    ingress.annotations[
                      'nginx.ingress.kubernetes.io/enable-cors'
                    ] == 'false'
                  "
                ></ValidationField>
              </v-col>
            </v-row>
          </v-expansion-panel-text>
        </v-expansion-panel>

        <!-- KUBERNETES -->
        <v-expansion-panel
          bg-color="rgb(var(--v-theme-on-surface-variant))"
          :style="advanced ? 'display: block;' : 'display: none;'"
        >
          <v-expansion-panel-title
            class="text-uppercase text-caption-2 font-weight-medium"
            color="secondary"
            >{{ $t("app.titles.kubernetes") }}</v-expansion-panel-title
          >
          <v-expansion-panel-text color="secondary">
            <h4 class="mb-5">
              {{ $t("app.titles.serviceAccountAnnotations") }}
            </h4>
            <v-row v-for="(annotation, index) in sAAnnotations" :key="index">
              <v-col cols="12" md="5">
                <ValidationField as="v-text-field" :validation="validation.field('sa-' + validationRowId(annotation))"
                  v-model="annotation.annotation"
                  :label="$t('global.annotation')"
                  :counter="120"
                ></ValidationField>
              </v-col>
              <v-col cols="12" md="6">
                <v-text-field
                  v-model="annotation.value"
                  :label="$t('global.value')"
                ></v-text-field>
              </v-col>
              <v-col cols="12" md="1">
                <v-btn
                  elevation="2"
                  icon
                  small
                  :aria-label="$t('app.a11y.removeSaAnnotation')"
                  @click="removeSAAnnotationLine(annotation.annotation)"
                >
                  <v-icon dark> mdi-minus </v-icon>
                </v-btn>
              </v-col>
            </v-row>
            <v-row>
              <v-col cols="12">
                <v-btn elevation="2" icon small :aria-label="$t('app.a11y.addSaAnnotation')"
                  @click="addSAAnnotationLine()">
                  <v-icon dark> mdi-plus </v-icon>
                </v-btn>
              </v-col>
            </v-row>
          </v-expansion-panel-text>
        </v-expansion-panel>

        <!-- ENVIRONMENT VARS -->
        <v-expansion-panel bg-color="rgb(var(--v-theme-cardBackground))">
          <v-expansion-panel-title
            class="text-uppercase text-caption-2 font-weight-medium"
            color="cardBackground"
            >{{
              $t("app.titles.environmentVariables")
            }}</v-expansion-panel-title
          >
          <v-expansion-panel-text color="cardBackground">
            <v-row>
              <v-col cols="12">
                <v-btn
                  variant="text"
                  size="small"
                  :prepend-icon="showEnvValues ? 'mdi-eye-off' : 'mdi-eye'"
                  @click="showEnvValues = !showEnvValues"
                >
                  {{ showEnvValues ? $t('app.form.hideEnvValues') : $t('app.form.showEnvValues') }}
                </v-btn>
              </v-col>
            </v-row>
            <v-row v-for="(envvar, index) in envVars" :key="index">
              <v-col cols="12" md="5">
                <ValidationField as="v-text-field" :validation="validation.field('env-' + validationRowId(envvar))"
                  v-model="envvar.name"
                  :label="$t('global.name')"
                  :counter="60"
                ></ValidationField>
              </v-col>
              <v-col cols="12" md="6">
                <v-text-field
                  v-model="envvar.value"
                  :label="$t('global.value')"
                  :type="showEnvValues ? 'text' : 'password'"
                  autocomplete="new-password"
                ></v-text-field>
              </v-col>
              <v-col cols="12" md="1">
                <v-btn
                  elevation="2"
                  icon
                  small
                  :aria-label="$t('app.a11y.removeEnvVar')"
                  @click="removeEnvLine(envvar.name)"
                >
                  <v-icon dark> mdi-minus </v-icon>
                </v-btn>
              </v-col>
            </v-row>

            <v-row>
              <v-col cols="12">
                <v-btn elevation="2" icon small :aria-label="$t('app.a11y.addEnvVar')"
                  @click="addEnvLine()">
                  <v-icon dark> mdi-plus </v-icon>
                </v-btn>
              </v-col>
            </v-row>

            <v-row>
              <v-col cols="12" md="9">
                <v-file-input
                  prepend-icon="mdi-file"
                  :label="$t('app.form.envFileInput')"
                  show-size
                  v-model="envFile"
                  @change="handleFileInput"
                ></v-file-input>
              </v-col>
              <v-col cols="12" md="3" class="d-flex align-center">
                <v-btn
                  variant="text"
                  prepend-icon="mdi-download"
                  :disabled="envVars.length === 0"
                  @click="downloadEnvFile"
                >
                  {{ $t('app.form.downloadEnvFile') }}
                </v-btn>
              </v-col>
            </v-row>
            <v-alert
              v-if="postgresWarnings.length > 0"
              type="warning"
              variant="tonal"
              class="mt-4"
              :title="$t('app.form.postgresEnvTitle')"
            >
              <ul class="pl-4">
                <li v-for="(warning, index) in postgresWarnings" :key="index">{{ warning }}</li>
              </ul>
            </v-alert>
          </v-expansion-panel-text>
        </v-expansion-panel>

        <!-- RESOURCES -->
        <v-expansion-panel bg-color="rgb(var(--v-theme-cardBackground))">
          <v-expansion-panel-title
            class="text-uppercase text-caption-2 font-weight-medium"
            color="cardBackground"
            >{{ $t("app.titles.resources") }}</v-expansion-panel-title
          >
          <v-expansion-panel-text color="cardBackground">
            <v-row>
              <v-col cols="12" md="6">
                <v-select
                  v-model="podsize"
                  :items="podsizes"
                  :label="$t('app.podSize')"
                  item-title="text"
                  item-value="value"
                  @update:modelValue="updatePodsize"
                ></v-select>
              </v-col>
            </v-row>

            <v-row>
              <v-col cols="12" md="6">
                <v-switch
                  v-model="autoscale"
                  :label="$t('app.autoscale')"
                  :hint="$t('app.form.autoscaleHint')"
                  color="primary"
                ></v-switch>
              </v-col>
            </v-row>

            <v-row v-if="!autoscale">
              <v-col cols="12" md="6">
                <ValidationField as="v-slider" :validation="validation.field('web-replicas')"
                  v-model="webreplicas"
                  :label="$t('app.webReplicas')"
                  max="10"
                  min="0"
                  step="1"
                  thumb-label="always"
                ></ValidationField>
              </v-col>
            </v-row>
            <v-row v-if="!autoscale">
              <v-col cols="12" md="6">
                <ValidationField as="v-slider" :validation="validation.field('worker-replicas')"
                  v-model="workerreplicas"
                  :label="$t('app.workerReplicas')"
                  max="10"
                  min="0"
                  step="1"
                  thumb-label="always"
                ></ValidationField>
              </v-col>
            </v-row>

            <v-row v-if="autoscale">
              <v-col cols="12" md="6">
                <ValidationField as="v-range-slider" :validation="validation.field('web-range')"
                  v-model="webreplicasrange"
                  :label="$t('app.webReplicas')"
                  max="10"
                  min="0"
                  step="1"
                  hint="pods"
                  thumb-label="always"
                ></ValidationField>
              </v-col>
            </v-row>

            <v-row v-if="autoscale">
              <v-col cols="12" md="6">
                <ValidationField as="v-range-slider" :validation="validation.field('worker-range')"
                  v-model="workerreplicasrange"
                  :label="$t('app.workerReplicas')"
                  max="10"
                  min="0"
                  step="1"
                  hint="pods"
                  thumb-label="always"
                ></ValidationField>
              </v-col>
            </v-row>
          </v-expansion-panel-text>
        </v-expansion-panel>

        <!-- VOLUMES -->
        <v-expansion-panel bg-color="rgb(var(--v-theme-cardBackground))">
          <v-expansion-panel-title
            class="text-uppercase text-caption-2 font-weight-medium"
            color="cardBackground"
            >{{ $t('app.titles.volumes') }}</v-expansion-panel-title
          >
          <v-expansion-panel-text color="cardBackground">
            <div v-for="(volume, index) in extraVolumes" :key="index">
              <v-row>
                <v-col cols="12" md="3">
                  <ValidationField as="v-text-field" :validation="validation.field('volume-name-' + validationRowId(volume))"
                    v-model="volume.name"
                    :label="$t('global.name')"
                  ></ValidationField>
                </v-col>
                <v-col cols="12" md="2">
                  <ValidationField as="v-text-field" :validation="validation.field('volume-size-' + validationRowId(volume))"
                    v-model="volume.size"
                    :label="$t('global.size')"
                    placeholder="1G"
                  ></ValidationField>
                </v-col>
                <v-col cols="12" md="1">
                  <v-btn
                    elevation="2"
                    icon
                    small
                    :aria-label="$t('app.a11y.removeVolume')"
                  @click="removeVolumeLine(volume.name)"
                  >
                    <v-icon dark> mdi-minus </v-icon>
                  </v-btn>
                </v-col>
              </v-row>

              <v-row>
                <v-col cols="12" md="2">
                  <v-select
                    v-model="volume.storageClass"
                    :items="storageclasses"
                    :label="$t('app.form.storageClass')"
                  ></v-select>
                </v-col>
                <v-col cols="12" md="3">
                  <ValidationField as="v-text-field" :validation="validation.field('volume-path-' + validationRowId(volume))"
                    v-model="volume.mountPath"
                    :label="$t('app.form.mountPath')"
                  ></ValidationField>
                </v-col>
                <v-col cols="12" md="3">
                  <ValidationField as="v-select" :validation="validation.field('volume-mode-' + validationRowId(volume))"
                    v-model="volume.accessModes[0]"
                    :items="['ReadWriteOnce', 'ReadWriteMany', 'ReadOnlyMany']"
                    :label="$t('app.form.accessMode')"
                  ></ValidationField>
                </v-col>
              </v-row>
            </div>

            <v-row>
              <v-col cols="12">
                <v-btn elevation="2" icon small :aria-label="$t('app.a11y.addVolume')"
                  @click="addVolumeLine()">
                  <v-icon dark> mdi-plus </v-icon>
                </v-btn>
              </v-col>
            </v-row>
          </v-expansion-panel-text>
        </v-expansion-panel>

        <!-- CRONJOBS -->
        <v-expansion-panel bg-color="rgb(var(--v-theme-cardBackground))">
          <v-expansion-panel-title
            class="text-uppercase text-caption-2 font-weight-medium"
            color="cardBackground"
            >{{ $t("app.titles.cronjobs") }}</v-expansion-panel-title
          >
          <v-expansion-panel-text color="cardBackground">
            <div v-for="(cronjob, index) in cronjobs" :key="index">
              <v-row>
                <v-col cols="12" md="3">
                  <ValidationField as="v-text-field" :validation="validation.field('cron-name-' + validationRowId(cronjob))"
                    v-model="cronjob.name"
                    :label="$t('global.name')"
                    :readonly="app != 'new'"
                  ></ValidationField>
                </v-col>
                <v-col cols="12" md="2">
                  <ValidationField as="v-text-field" :validation="validation.field('cron-schedule-' + validationRowId(cronjob))"
                    v-model="cronjob.schedule"
                    :label="$t('app.cronjobs.schedule')"
                    placeholder="* * * * *"
                  ></ValidationField>
                </v-col>
                <v-col cols="12" md="1">
                  <v-btn
                    elevation="2"
                    icon
                    small
                    :aria-label="$t('app.a11y.removeCronjob')"
                  @click="removeCronjobLine(cronjob.name)"
                  >
                    <v-icon dark> mdi-minus </v-icon>
                  </v-btn>
                </v-col>
              </v-row>

              <v-row>
                <v-col cols="12" md="3">
                  <ValidationField as="v-text-field" :validation="validation.field('cron-image-' + validationRowId(cronjob))"
                    v-model="cronjob.image"
                    :label="$t('app.cronjobs.image')"
                  ></ValidationField>
                </v-col>
                <v-col cols="12" md="3">
                  <v-text-field
                    v-model="cronjob.command"
                    :label="$t('app.cronjobs.command')"
                  ></v-text-field>
                </v-col>
              </v-row>
            </div>

            <v-row>
              <v-col cols="12">
                <v-btn elevation="2" icon small :aria-label="$t('app.a11y.addCronjob')"
                  @click="addCronjobLine()">
                  <v-icon dark> mdi-plus </v-icon>
                </v-btn>
              </v-col>
            </v-row>
          </v-expansion-panel-text>
        </v-expansion-panel>

        <!-- HEALTHCHECK -->
        <v-expansion-panel
          bg-color="rgb(var(--v-theme-on-surface-variant))"
          :style="advanced ? 'display: block;' : 'display: none;'"
        >
          <v-expansion-panel-title
            class="text-uppercase text-caption-2 font-weight-medium"
            color="secondary"
            >{{ $t("app.titles.healthChecks") }}</v-expansion-panel-title
          >
          <v-expansion-panel-text color="secondary">
            <v-row>
              <v-col cols="12" md="3">
                <v-switch
                  v-model="healthcheck.enabled"
                  :label="$t('app.form.healthCheckEnabled')"
                  color="primary"
                ></v-switch>
              </v-col>
            </v-row>
            <v-row>
              <v-col cols="12" md="3">
                <ValidationField as="v-text-field" :validation="validation.field('health-path')"
                  v-model="healthcheck.path"
                  :label="$t('app.form.healthCheckPath')"
                  :counter="60"
                ></ValidationField>
              </v-col>
              <v-col cols="12" md="3">
                <ValidationField as="v-text-field" :validation="validation.field('health-startupSeconds')"
                  v-model="healthcheck.startupSeconds"
                  :label="$t('app.form.healthCheckStartupSeconds')"
                  :counter="60"
                ></ValidationField>
              </v-col>
              <v-col cols="12" md="3">
                <ValidationField as="v-text-field" :validation="validation.field('health-timeoutSeconds')"
                  v-model="healthcheck.timeoutSeconds"
                  :label="$t('app.form.healthcheckTimeoutSeconds')"
                  :counter="60"
                ></ValidationField>
              </v-col>
              <v-col cols="12" md="3">
                <ValidationField as="v-text-field" :validation="validation.field('health-periodSeconds')"
                  v-model="healthcheck.periodSeconds"
                  :label="$t('app.form.healthCheckIntervalSeconds')"
                  :counter="60"
                ></ValidationField>
              </v-col>
            </v-row>
          </v-expansion-panel-text>
        </v-expansion-panel>
      </v-expansion-panels>

      <!-- ADDONS -->
      <div class="app-addons-section">
        <div class="uct-section-title">
          {{ $t("app.titles.addOns") }}
        </div>
        <!-- en una app ya creada los addons se guardan al instante; la versión
             nueva de la app evita que el próximo "Actualizar" choque -->
        <Addons
          v-model:addons="addons"
          :appname="name"
          :pipeline="pipeline"
          :phase="phase"
          :persisted="app !== 'new'"
          :env-vars="envVars"
          @saved="onAddonsSaved"
        />
        <!-- las variables de la app y sus addons de Postgres tienen que coincidir -->
        <v-alert
          v-if="postgresWarnings.length > 0"
          type="warning"
          variant="tonal"
          class="mt-4"
          :title="$t('app.form.postgresEnvTitle')"
        >
          <ul class="pl-4">
            <li v-for="(warning, index) in postgresWarnings" :key="index">{{ warning }}</li>
          </ul>
        </v-alert>
      </div>

      <!-- ENV VAR OVERLAP DIALOG -->
      <v-dialog v-model="envOverlapDialog" max-width="800px" persistent>
        <v-card color="cardBackground" class="uct-card uct-dialog-card app-overlap-dialog">
          <v-card-title class="text-h6 font-weight-bold">
            {{ $t("app.form.envVarConflicts") }}
          </v-card-title>
          <v-card-text>
            <p class="mb-4">
              {{ $t("app.form.envVarConflictsDescription") }}
            </p>
            <v-data-table
              class="app-overlap-table"
              v-model="selectedOverlaps"
              :headers="overlapHeaders"
              :items="envOverlaps"
              item-value="name"
              show-select
            >
              <template v-slot:[`item.oldValue`]="{ item }">
                <code class="text-caption">{{ item.oldValue }}</code>
              </template>
              <template v-slot:[`item.newValue`]="{ item }">
                <code class="text-caption">{{ item.newValue }}</code>
              </template>
            </v-data-table>
          </v-card-text>
          <v-card-actions>
            <v-spacer></v-spacer>
            <v-btn variant="text" @click="cancelOverlapDialog">
              {{ $t("global.cancel") }}
            </v-btn>
            <v-btn color="primary" @click="applyOverlapChanges">
              {{ $t("global.applyChanges") }}
            </v-btn>
          </v-card-actions>
        </v-card>
      </v-dialog>

      <!-- SUBMIT -->
      <FormValidationSummary :validation="validation" :reason="loading ? $t('validation.loading') : loadError ? $t('validation.loadError') : undefined" />
      <div class="app-form-actions">
        <v-btn
          color="primary"
          v-if="app == 'new'"
          elevation="0"
          prepend-icon="mdi-plus"
          size="large"
          variant="flat"
          type="submit"
          :disabled="!validation.valid || loading || loadError"
          >{{ $t("global.create") }}</v-btn
        >
        <v-btn
          color="primary"
          v-if="app != 'new'"
          elevation="0"
          prepend-icon="mdi-content-save-outline"
          size="large"
          variant="flat"
          type="submit"
          :disabled="!validation.valid || loading || loadError"
          >{{ $t("global.update") }}</v-btn
        >
      </div>
    </v-container>
  </v-form>
</template>

<script lang="ts">
import { joinCommand, splitCommand } from "../../utils/commandLine";
import { mergeDefaults } from "../../utils/mergeDefaults";
import { useAvailableStorageClass } from "../../utils/storageClass";
import axios from "axios";
import formValidationMixin from "../../composables/formValidationMixin";
import { advancedAppFields } from "../../validation/advancedApps";
import { appFields } from "../../validation/apps";
import type { ValidationFieldDefinition } from "../../composables/useFormValidation";
import Addons from "./addons.vue";
import { defineComponent } from "vue";
import { useKuberoStore } from "../../stores/kubero";
import { handledApiErrorConfig, notifyApiError } from "../../utils/apiFeedback";
import Breadcrumbs from "../breadcrumbs.vue";
import { postgresEnvWarnings } from "../../utils/postgresEnv";
import Swal from "sweetalert2";

type App = {
  name: string;
  git: {
    repository: GitRepo;
  };
  phases: {
    name: string;
    enabled: boolean;
  }[];
};

type AppList = {
  items: App[];
};

type Cronjob = {
  name: string;
  schedule: string;
  image: string;
  command: any;
  restartPolicy: string;
};

type Podsize = {
  text: string;
  value: string;
};

type Volume = {
  name: string;
  emptyDir: boolean;
  storageClass: string;
  size: string;
  accessMode: string;
  accessModes: string[];
  mountPath: string;
};

type Addon = {
  id: string;
  kind: string;
  version: string;
  env: string[];
  icon: string;
  displayName: string;
  resourceDefinitions: any;
  formfields: FormField[];
};

type FormField = {
  name: string;
  label: string;
  type: string;
  default: string | number | boolean;
  required: boolean;
  options: string[];
};

type Ingress = {
  annotations: any;
  className: string;
  hosts: {
    host: string;
    paths: {
      path: "/";
      pathType: "ImplementationSpecific" | "Prefix" | "Exact";
    }[];
  }[];
  tls: {
    hosts: string[];
    secretName: string;
  }[];
};

type ServiceAccount = {
  annotations: any;
};

type Buildpack = {
  name?: string;
  run: BuildpackStepConfig;
  build: {
    command: string;
  };
  fetch: BuildpackStepConfig;
};

type BuildpackStepConfig = {
  readOnlyAppStorage: boolean;
  command: string;
  securityContext: {
    readOnlyRootFilesystem: boolean;
    allowPrivilegeEscalation: boolean;
    runAsNonRoot: boolean;
    runAsUser: number;
    runAsGroup: number;
    capabilities: {
      add: string[];
      drop: string[];
    };
  };
};

type GitRepo = {
  admin: boolean;
  clone_url: string;
  default_branch: string;
  description: string;
  homepage: string;
  id: number;
  language: string;
  name: string;
  node_id: string;
  owner: string;
  private: boolean;
  push: boolean;
  ssh_url: string;
  visibility: string;
};

export type EnvVar = {
  name: string;
  value: string;
};

type SAAnnotations = {
  annotation: string;
  value: string;
};

type Phase = {
  name: string;
  enabled: boolean;
  context: string;
  domain: string;
  defaultTTL?: number;
  defaultEnvvars: EnvVar[];
};

const CUSTOM_INGRESS_KEY_PATTERN =
  /^([a-z0-9]([-a-z0-9]*[a-z0-9])?(\.[a-z0-9]([-a-z0-9]*[a-z0-9])?)*\/)?[A-Za-z0-9]([-A-Za-z0-9_.]*[A-Za-z0-9])?$/;

const MANAGED_INGRESS_ANNOTATIONS = [
  "cert-manager.io/cluster-issuer",
  "kubernetes.io/tls-acme",
  "nginx.ingress.kubernetes.io/whitelist-source-range",
  "nginx.ingress.kubernetes.io/denylist-source-range",
  "nginx.ingress.kubernetes.io/force-ssl-redirect",
  "nginx.ingress.kubernetes.io/proxy-buffer-size",
  "nginx.ingress.kubernetes.io/enable-cors",
  "nginx.ingress.kubernetes.io/cors-allow-origin",
  "nginx.ingress.kubernetes.io/cors-allow-headers",
  "nginx.ingress.kubernetes.io/cors-expose-headers",
  "nginx.ingress.kubernetes.io/cors-allow-credentials",
  "nginx.ingress.kubernetes.io/cors-max-age",
  "nginx.ingress.kubernetes.io/cors-allow-methods",
];

export default defineComponent({
  mixins: [formValidationMixin],
  props: {
    pipeline: {
      type: String,
      default: "MISSING",
    },
    phase: {
      type: String,
      default: "MISSING",
    },
    app: {
      type: String,
      default: "new",
    },
  },
  data() {
    return {
      loading: false,
      breadcrumbItems: [
        {
          label: "breadcrumbs.dashboard",
          textKey: "navigation.pipelines",
          disabled: false,
          to: { name: "Pipelines", params: {} },
        },
        {
          label: "breadcrumbs.pipeline",
          text: this.pipeline,
          disabled: false,
          to: { name: "Pipeline Apps", params: { pipeline: this.pipeline } },
        },
        {
          label: "breadcrumbs.phase",
          textKey: `pipeline.phases.${this.phase}`,
          disabled: false,
          to: this.getAppBreadcrumbLink(),
        },
        {
          label: "breadcrumbs.app",
          text: this.app,
          disabled: false,
          to: this.getAppBreadcrumbLink(),
        },
      ],
      takenDomains: [] as string[],
      advanced: localStorage.getItem("kubero-advanced-app-config") === "true",
      panel: [0],
      valid: false,
      sleep: "disabled",
      sleepEnabled: false,
      envFile: null as File | null,
      basicAuth: {
        enabled: false,
        realm: "Authentication required",
        accounts: [] as { user: string; pass: string }[],
      },
      buildpack: {
        run: {
          readOnlyAppStorage: true,
          command: "",
          securityContext: {
            readOnlyRootFilesystem: true,
            allowPrivilegeEscalation: false,
            runAsNonRoot: false,
            runAsUser: 0,
            runAsGroup: 0,
            capabilities: {
              add: [],
              drop: [],
            },
          },
        },
        build: {
          command: "",
        },
        fetch: {
          readOnlyAppStorage: true,
          command: "",
          securityContext: {
            readOnlyRootFilesystem: true,
            allowPrivilegeEscalation: false,
            runAsNonRoot: false,
            runAsUser: 0,
            runAsGroup: 0,
            capabilities: {
              add: [],
              drop: [],
            },
          },
        },
      } as Buildpack,
      image: {
        run: {
          readOnlyAppStorage: true,
          command: "",
          securityContext: {
            readOnlyRootFilesystem: true,
            allowPrivilegeEscalation: false,
            runAsNonRoot: false,
            runAsUser: 0,
            runAsGroup: 0,
            capabilities: {
              add: [],
              drop: [],
            },
          },
        },
        build: {
          command: "",
        },
        fetch: {
          readOnlyAppStorage: true,
          command: "",
          securityContext: {
            readOnlyRootFilesystem: true,
            allowPrivilegeEscalation: false,
            runAsNonRoot: false,
            runAsUser: 0,
            runAsGroup: 0,
            capabilities: {
              add: [],
              drop: [],
            },
          },
        },
      } as Buildpack,
      imageTag: "",
      deploymentstrategy: "docker",
      buildstrategy: "plain",
      pipelineData: {
        domain: "",
        dockerimage: "",
        buildpack: {} as Buildpack,
        git: {
          provider: "",
          repository: {} as GitRepo,
        },
        buildstrategy: "plain",
        deploymentstrategy: "docker",
        phases: [] as Phase[],
      },
      name: "",
      resourceVersion: "",
      // configuración (metadata.generation) cargada: permite guardar aunque el
      // operador haya escrito el estado de la app después de abrir el formulario
      generation: "",
      // si falla la carga al editar, el formulario queda con valores por
      // defecto: guardarlo sobrescribiría la app real con datos vacíos
      loadError: false,
      /*
      phases: [
        { text: 'Production', value: 'production' },
        { text: 'Staging', value: 'stage' },
        { text: 'Testing', value: 'test' },
      ],
      */
      gitrepo: {
        admin: false,
        clone_url: "",
        default_branch: "main",
        description: "",
        homepage: "",
        id: 0,
        language: "",
        name: "",
        node_id: "",
        owner: "",
        private: false,
        push: true,
        ssh_url: "",
        visibility: "public",
      } as GitRepo,
      branch: "main",
      docker: {
        image: "ghcr.io/kubero-dev/idler",
        tag: "latest",
        command: "",
      },
      autodeploy: true,
      sslIndex: [] as (boolean | undefined)[],
      envVars: [
        //{ name: '', value: '' },
      ] as EnvVar[],
      showEnvValues: false,
      sAAnnotations: [
        //{ annotation: '', value: '' },
      ] as SAAnnotations[],
      containerPort: 8080,
      podsize: "",
      podsizes: [
        /*
        { text: 'Small (0.2m cpu, 0.5g ram)', value: 'small' },
        { text: 'Medium (0.5m cpu, 1g ram)', value: 'medium' },
        { text: 'Large (1m cpu, 1.5g ram)', value: 'large' },
        { text: 'XLarge (2m cpu, 2.5g ram)', value: 'xlarge' },
        */
      ] as Podsize[],
      autoscale: false,
      webreplicas: 1,
      workerreplicas: 0,
      webreplicasrange: [1, 3],
      workerreplicasrange: [0, 0],
      cronjobs: [
        /*
        {
          name: '',
          schedule: '',
          image: '',
          command: '',
          restartPolicy: 'OnFailure',
        },
        */
      ] as Cronjob[],
      ingressClasses: [
        /*
        'nginx',
        */
      ] as string[],
      storageclasses: [
        /*
        'standard',
        'standard-fast',
*/
      ] as string[],
      extraVolumes: [
        /*
        {
          name: 'example-volume',
          emptyDir: false,
          storageClass: 'standard',
          size: '1Gi',
          accessMode: ['ReadWriteOnce']
          mountPath: '/example/path',
        },
        */
      ] as Volume[],
      addons: [
        /*
        {
          id: "redis",
          name: 'Redis',
          version: 'v0.0.1'
        },
        */
      ] as Addon[],
      letsecryptClusterIssuer: "letsencrypt-prod",
      // deprecated in version 1.11.0
      security: {
        allowPrivilegeEscalation: false,
        runAsNonRoot: false,
        readOnlyRootFilesystem: true,
        runAsUser: 0,
        runAsGroup: 0,
        capabilities: {
          add: [],
          drop: [],
        },
      },
      serviceAccount: {
        annotations: {} as any,
      } as ServiceAccount,
      customIngressAnnotations: [] as { annotation: string; value: string }[],
      ingress: {
        annotations: {
          "nginx.ingress.kubernetes.io/whitelist-source-range": "",
          "nginx.ingress.kubernetes.io/denylist-source-range": "",
          "nginx.ingress.kubernetes.io/force-ssl-redirect": "false",
          "nginx.ingress.kubernetes.io/proxy-buffer-size": "4k",
          "nginx.ingress.kubernetes.io/enable-cors": "false",
          "nginx.ingress.kubernetes.io/cors-allow-origin": "*",
          "nginx.ingress.kubernetes.io/cors-allow-headers":
            "DNT,Keep-Alive,User-Agent,X-Requested-With,If-Modified-Since,Cache-Control,Content-Type,Range,Authorization",
          "nginx.ingress.kubernetes.io/cors-expose-headers": "*",
          "nginx.ingress.kubernetes.io/cors-allow-credentials": "true",
          "nginx.ingress.kubernetes.io/cors-max-age": "1728000",
          "nginx.ingress.kubernetes.io/cors-allow-methods":
            "GET, PUT, POST, DELETE, PATCH, OPTIONS",
        },
        hosts: [
          {
            host: "",
            paths: [{ path: "/", pathType: "ImplementationSpecific" }],
          },
        ],
        tls: [] as { hosts: string[]; secretName: string }[],
      } as Ingress,
      capabilities: [
        "AUDIT_CONTROL",
        "AUDIT_READ",
        "AUDIT_WRITE",
        "BLOCK_SUSPEND",
        "CHOWN",
        "DAC_OVERRIDE",
        "DAC_READ_SEARCH",
        "FOWNER",
        "FSETID",
        "IPC_LOCK",
        "IPC_OWNER",
        "KILL",
        "LEASE",
        "LINUX_IMMUTABLE",
        "MAC_ADMIN",
        "MAC_OVERRIDE",
        "MKNOD",
        "NET_ADMIN",
        "NET_BIND_SERVICE",
        "NET_BROADCAST",
        "NET_RAW",
        "SETFCAP",
        "SETGID",
        "SETPCAP",
        "SETUID",
        "SYS_ADMIN",
        "SYS_BOOT",
        "SYS_CHROOT",
        "SYS_MODULE",
        "SYS_NICE",
        "SYS_PACCT",
        "SYS_PTRACE",
        "SYS_RAWIO",
        "SYS_RESOURCE",
        "SYS_TIME",
        "SYS_TTY_CONFIG",
        "SYSLOG",
        "WAKE_ALARM",
      ],
      healthcheck: {
        enabled: false,
        path: "/",
        startupSeconds: 90,
        timeoutSeconds: 3,
        periodSeconds: 10,
      },
      // Environment variable overlap dialog state
      envOverlapDialog: false,
      envOverlaps: [] as { name: string; oldValue: string; newValue: string }[],
      selectedOverlaps: [] as string[],
      pendingEnvVars: [] as EnvVar[],
    };
  },
  computed: {
    validationFields(): ValidationFieldDefinition[] {
      return [...appFields({ name: this.name, creating: this.app === "new", containerPort: this.containerPort, docker: this.docker, hosts: this.ingress.hosts, envVars: this.envVars, takenDomains: this.takenDomains }, key => this.$t(key), this.revealValidation), ...advancedAppFields({ basicAuth: this.basicAuth, security: this.buildpack.run.securityContext, autoscale: this.autoscale, webreplicas: this.webreplicas, workerreplicas: this.workerreplicas, webreplicasrange: this.webreplicasrange, workerreplicasrange: this.workerreplicasrange, healthcheck: this.healthcheck, extraVolumes: this.extraVolumes, cronjobs: this.cronjobs, customIngressAnnotations: this.customIngressAnnotations, sAAnnotations: this.sAAnnotations, annotations: this.ingress.annotations }, key => this.$t(key), this.revealValidation)];
    },
    kuberoConfig() {
      const store = useKuberoStore();
      return store.kubero;
    },
    overlapHeaders() {
      return [
        { title: this.$t('app.form.variableName'), key: 'name' },
        { title: this.$t('app.form.currentValue'), key: 'oldValue' },
        { title: this.$t('app.form.newValue'), key: 'newValue' },
      ];
    },
    // Avisos (sin bloquear el guardado) cuando las variables de conexión de la
    // app no coinciden con sus addons de Postgres: host, puerto, usuario,
    // contraseña o base distintos
    postgresWarnings(): string[] {
      return postgresEnvWarnings(this.envVars, this.addons).map((warning) =>
        this.$t(`app.form.${warning.key}`, warning.params),
      );
    },
    duplicateEnvVarNames() {
      const names = this.envVars.map(env => env.name.trim()).filter(name => name !== '');
      const duplicates = names.filter((name, index) => names.indexOf(name) !== index);
      return [...new Set(duplicates)];
    },
  },
  watch: {
    advanced(newValue) {
      localStorage.setItem("kubero-advanced-app-config", newValue.toString());
    },
  },
  async mounted() {
    this.loading = true;
    try {
      await Promise.all([
        this.loadPipelineAndApp(),
        this.loadStorageClasses(),
        this.loadPodsizeList(),
        this.loadClusterIssuers(),
        this.getDomains(),
      ]);

      if (this.$route.query.template) {
        const template = this.$route.query.template as string;
        await this.loadTemplate(template);
      }
    } catch {
      this.loadError = true;
    } finally {
      this.loading = false;
    }

    //this.buildPipeline = this.$vuetify.buildPipeline
    //console.log("loadPipeline", this.$vuetify.buildPipeline);
  },
  components: {
    Addons,
    Breadcrumbs,
  },
  methods: {
    revealValidation(index: number) {
      if ([1, 2, 3, 4, 5, 10].includes(index)) this.advanced = true;
      if (!this.panel.includes(index)) this.panel = [...this.panel, index];
    },
    // un addon creado o quitado al instante cambia la app en el clúster: el
    // formulario toma su versión nueva para que "Actualizar" no choque
    onAddonsSaved(saved: { resourceVersion?: string; generation?: number }) {
      if (saved?.resourceVersion) this.resourceVersion = saved.resourceVersion;
      if (saved?.generation !== undefined) this.generation = String(saved.generation);
    },
    addDomainLine() {
      this.ingress.hosts.push({
        host: "",
        paths: [{ path: "/", pathType: "ImplementationSpecific" }],
      });
      this.sslIndex.push(false);
    },
    removeDomainLine(index: number) {
      this.ingress.hosts.splice(index, 1);
      this.sslIndex.splice(index, 1);
    },
    whiteListDomains(domainsList: string[]) {
      return domainsList.filter(domain => !this.ingress.hosts.some(host => host.host === domain));
    },
    async getDomains() {
      return axios.get("/api/kubernetes/domains").then((response) => {
        // Al editar se excluye el dominio propio de la app (lo hace loadApp).
        // Al crear no hay dominio propio: excluir el dominio inicial (el del
        // pipeline) dejaba pasar un dominio que ya usa otra app.
        this.takenDomains = this.app === "new" ? response.data : this.whiteListDomains(response.data);
      });
    },
    checkDomainAvailability(domain: string) {
      if (this.takenDomains.includes(domain)) {
        return false;
      } else {
        return true;
      }
    },
    getAppBreadcrumbLink() {
      if (this.app == "new") {
        return { name: "Pipeline Apps", params: { pipeline: this.pipeline } };
      } else {
        return {
          name: "App Dashboard",
          params: { pipeline: this.pipeline, phase: this.phase, app: this.app },
        };
      }
    },
    async loadClusterIssuers() {
      return axios.get("/api/config/clusterissuer").then((response) => {
        this.letsecryptClusterIssuer = response.data.clusterissuer;
      });
    },
    async loadTemplate(template: string) {
      return axios.get("/api/templates/" + template).then((response) => {
        this.name = response.data.name;
        // Al escribir el nombre, el dominio pasa a ser nombre.dominio-del-pipeline;
        // con el nombre de la plantilla eso no ocurría y la app pedía el dominio
        // del pipeline solo (en la U, inf.uct.cl, que ya es de otra app).
        this.changeName(this.name);
        this.containerPort = response.data.image.containerPort;
        this.deploymentstrategy = response.data.deploymentstrategy;

        this.docker.image = response.data.image.repository;
        this.docker.tag = response.data.image.tag;

        // una plantilla puede no traer alguna de estas listas. PORT y PROC_TYPE
        // las define Kubero (#231): si la plantilla las trae con el mismo valor
        // que pondría Kubero se quitan, en vez de bloquear el formulario.
        const setByKubero: Record<string, string> = {
          PORT: String(this.containerPort),
          PROC_TYPE: "web",
        };
        this.envVars = (response.data.envVars ?? []).filter(
          (envVar: EnvVar) => setByKubero[envVar?.name] !== String(envVar?.value)
        );
        if (
          response.data.serviceAccount &&
          response.data.serviceAccount.annotations
        ) {
          this.sAAnnotations = Object.entries(
            response.data.serviceAccount.annotations
          ).map(([key, value]) => ({
            annotation: key,
            value: value as string,
          }));
        }
        // alguna plantilla trae un solo volumen como objeto y no como lista, o
        // un volumen sin modo de acceso: se completa con lo que espera el
        // formulario (sin clase de almacenamiento, la primera del clúster)
        const volumes = response.data.extraVolumes;
        const volumeList = Array.isArray(volumes)
          ? volumes
          : volumes && typeof volumes === "object" ? [volumes] : [];
        // Si la plantilla pide una clase de almacenamiento que el clúster no
        // tiene (casi siempre "standard"; en la U no existe), el disco nunca se
        // crea: se usa la del clúster, también en los addons de la plantilla.
        this.extraVolumes = useAvailableStorageClass(volumeList.map((volume: any) =>
          mergeDefaults(
            {
              name: "",
              emptyDir: false,
              storageClass: this.storageclasses[0] ?? "",
              size: "1Gi",
              accessMode: "ReadWriteOnce",
              accessModes: ["ReadWriteOnce"],
              mountPath: "",
            },
            volume
          )
        ), this.storageclasses);
        this.cronjobs = response.data.cronjobs ?? [];
        this.addons = useAvailableStorageClass(response.data.addons ?? [], this.storageclasses);

        // Antes se miraba si el formulario tenía comprobación de estado (siempre)
        // en vez de si la traía la plantilla: con una plantilla sin
        // `healthcheck` (ninguna de las de Kubero la trae) quedaba undefined,
        // las validaciones fallaban y el botón Crear no se habilitaba.
        this.healthcheck = mergeDefaults(this.healthcheck, response.data.healthcheck);

        // Las plantillas traen solo lo que cambian (p. ej. readOnlyRootFilesystem):
        // se combina con la configuración por defecto en vez de reemplazarla,
        // o se perdían el usuario y el grupo y el formulario no dejaba guardar.
        if (response.data.image.build) {
          this.buildpack.build = mergeDefaults(this.buildpack.build, response.data.image.build);
        }

        if (response.data.image.run) {
          this.buildpack.run = mergeDefaults(this.buildpack.run, response.data.image.run);
        }

        // Casi ninguna plantilla dice si su imagen puede correr con la raíz en
        // solo lectura (157 de 172), y muchas no pueden: pgAdmin, phpMyAdmin,
        // n8n... se caen al arrancar con "Read-only file system". Si la
        // plantilla no lo indica, se crea con la raíz escribible; si lo indica,
        // se respeta. El resto de la seguridad queda igual.
        if (response.data.image.run?.securityContext?.readOnlyRootFilesystem === undefined) {
          this.buildpack.run.securityContext.readOnlyRootFilesystem = false;
        }

        // Open Panel if there is some data to show
        if (this.envVars.length > 0) {
          this.panel.push(6);
        }
        if (Object.keys(this.sAAnnotations).length > 0) {
          this.panel.push(5);
        }
        if (this.extraVolumes.length > 0) {
          this.panel.push(8);
        }
        if (this.cronjobs.length > 0) {
          this.panel.push(9);
        }

        // Backward compatibility older v1.11.1
        if (
          this.buildpack &&
          this.buildpack.run &&
          this.buildpack.run.readOnlyAppStorage === undefined
        ) {
          this.buildpack.run.readOnlyAppStorage = true;
        }
      });
    },
    changeName(name: string) {
      this.ingress.hosts[0].host = name + "." + this.pipelineData.domain;
    },
    async loadPipelineAndApp() {
      return axios.get("/api/pipelines/" + this.pipeline).then((response) => {
        this.pipelineData = response.data;

        if (this.pipelineData.dockerimage) {
          this.docker.image = this.pipelineData.dockerimage;
        }

        if (this.pipelineData.buildpack) {
          this.buildpack = this.pipelineData.buildpack;
        }
        this.buildstrategy = this.pipelineData.buildstrategy;
        //this.deploymentstrategy = this.pipelineData.deploymentstrategy;

        if (this.app == "new") {
          this.deploymentstrategy = "docker";

          // extract domain from pipeline phase
          for (let i = 0; i < this.pipelineData.phases.length; i++) {
            if (this.pipelineData.phases[i].name == this.phase) {
              if (
                this.pipelineData.phases[i].domain &&
                this.pipelineData.phases[i].domain != ""
              ) {
                this.ingress.hosts[0].host = this.pipelineData.phases[i].domain;
              } else {
                this.ingress.hosts[0].host = this.pipelineData.domain;
              }
            }
          }

          // extract defaultEnvvars from pipeline phase
          for (let i = 0; i < this.pipelineData.phases.length; i++) {
            if (this.pipelineData.phases[i].name == this.phase) {
              this.envVars = this.pipelineData.phases[i].defaultEnvvars;
            }
          }

          // Open Panel if there is some data to show
          if (this.envVars.length > 0) {
            this.panel.push(6);
          }

          /* TODO: auto select/sugest buildpack based on language
            switch (this.pipelineData.github.repository.language) {
              case "JavaScript":
                this.buildpack = 'NodeJS';
                break;
              case "Python":
                this.buildpack = 'Python';
                break;
              default:
                this.buildpackDisabled = false;
                //this.buildpack = "";
                break;
            }
            */
        }

        // Backward compatibility older v1.11.1
        if (
          this.buildpack &&
          this.buildpack.run &&
          this.buildpack.run.readOnlyAppStorage === undefined
        ) {
          this.buildpack.run.readOnlyAppStorage = true;
        }

        if (this.app != "new") {
          return this.loadApp();
        }
      });
    },
    async loadStorageClasses() {
      return axios.get("/api/kubernetes/storageclasses").then((response) => {
        for (let i = 0; i < response.data.length; i++) {
          this.storageclasses.push(response.data[i].name);
        }
      });
    },

    async loadPodsizeList() {
      return axios.get("/api/config/podsizes").then((response) => {
        if (response.data.length > 0 && this.app == "new") {
          this.podsize = response.data[0];
        }
        for (let i = 0; i < response.data.length; i++) {
          this.podsizes.push({
            text: response.data[i].description,
            value: response.data[i],
          });
        }
      });
    },
    // eslint-disable-next-line no-unused-vars
    updatePodsize(podsize: any) {
      //console.log(podsize);
      //this.podsize = podsize;
    },

    deleteApp() {
      axios
        .delete(`/api/apps/${this.pipeline}/${this.phase}/${this.app}`)
        .then(() => {
          // wait for 1 second and redirect to apps page
          // this avoids a race condition with the backend
          setTimeout(() => {
            this.$router.push(`/pipeline/${this.pipeline}/apps`);
          }, 1000);
        })
        .catch((error) => {
          console.log(error);
        });
    },
    loadApp() {
      if (this.app !== "new") {
        this.loadError = false;
        return axios
          .get(`/api/apps/${this.pipeline}/${this.phase}/${this.app}`)
          .then((response) => {
            if (!response.data?.spec || !response.data?.metadata) {
              this.loadError = true;
              return;
            }
            this.resourceVersion = response.data.metadata.resourceVersion;
            this.generation = String(response.data.metadata.generation ?? "");

            // Open Panel if there is some data to show
            if (response.data.spec.envVars.length > 0) {
              this.panel.push(6);
            }
            if (
              response.data.spec.serviceAccount &&
              Object.entries(response.data.spec.serviceAccount?.annotations)
                .length > 0
            ) {
              this.panel.push(5);
            }
            if (response.data.spec.extraVolumes.length > 0) {
              this.panel.push(8);
            }
            if (response.data.spec.cronjobs.length > 0) {
              this.panel.push(9);
            }

            let command = "";
            if (response.data.spec.image.command) {
              command = response.data.spec.image.command.join(" ");
            }

            this.security = response.data.spec.image.run.securityContext || {};

            this.deploymentstrategy = response.data.spec.deploymentstrategy;
            this.buildstrategy = response.data.spec.buildstrategy || "plain";
            this.name = response.data.spec.name;
            this.sleep = response.data.spec.sleep;
            this.basicAuth = response.data.spec.basicAuth || {
              enabled: false,
              realm: "Authentication required",
              accounts: [],
            };
            this.buildpack = {
              run: response.data.spec.image.run,
              build: response.data.spec.image.build,
              fetch: response.data.spec.image.fetch,
            };
            this.gitrepo = response.data.spec.gitrepo;
            this.branch = response.data.spec.branch;
            this.imageTag = response.data.spec.imageTag;
            this.docker.image = response.data.spec.image.repository || "";
            this.docker.tag = response.data.spec.image.tag || "latest";
            this.docker.command = command;
            this.autodeploy = response.data.spec.autodeploy;
            this.envVars = response.data.spec.envVars;
            this.serviceAccount = response.data.spec.serviceAccount;
            if (
              response.data.spec.serviceAccount &&
              response.data.spec.serviceAccount.annotations
            ) {
              this.sAAnnotations = Object.entries(
                response.data.spec.serviceAccount.annotations
              ).map(([key, value]) => ({
                annotation: key,
                value: value as string,
              }));
            }
            this.extraVolumes = response.data.spec.extraVolumes;
            this.containerPort = response.data.spec.image.containerPort;
            this.podsize = response.data.spec.podsize;
            this.autoscale = response.data.spec.autoscale;
            this.webreplicas = response.data.spec.web.replicaCount;
            this.workerreplicas = response.data.spec.worker.replicaCount;
            this.webreplicasrange = [
              response.data.spec.web.autoscaling.minReplicas,
              response.data.spec.web.autoscaling.maxReplicas,
            ];
            this.workerreplicasrange = [
              response.data.spec.worker.autoscaling.minReplicas,
              response.data.spec.worker.autoscaling.maxReplicas,
            ];
            this.cronjobs =
              this.cronjobUnformat(response.data.spec.cronjobs) || [];
            this.addons = response.data.spec.addons || [];
            this.ingress = response.data.spec.ingress || {};
            // Kubernetes solo acepta texto en las anotaciones: una app guardada
            // antes con `true` sin comillas (el interruptor de SSL lo mandaba
            // así) no se podía instalar. Se pasa a texto al cargarla, y así el
            // interruptor también muestra su estado real.
            this.ingress.annotations = Object.fromEntries(
              Object.entries(this.ingress.annotations || {}).map(
                ([key, value]) => [
                  key,
                  typeof value === "boolean" || typeof value === "number"
                    ? String(value)
                    : value,
                ]
              )
            );
            this.customIngressAnnotations = Object.entries(
              this.ingress.annotations || {}
            )
              .filter(([key]) => !MANAGED_INGRESS_ANNOTATIONS.includes(key))
              .map(([annotation, value]) => ({
                annotation,
                value: String(value),
              }));
            this.healthcheck = response.data.spec.healthcheck || {
              enabled: true,
              path: "/",
              startupSeconds: 90,
              timeoutSeconds: 30,
              periodSeconds: 10,
            };

            // iterate over ingress hosts and fill sslIndex
            for (let i = 0; i < this.ingress.hosts.length; i++) {
              this.sslIndex.push(
                this.ingress.tls[0].hosts.includes(this.ingress.hosts[i].host)
              );
            }

            // Backward compatibility older v1.11.1
            if (
              this.buildpack &&
              this.buildpack.run &&
              this.buildpack.run.readOnlyAppStorage === undefined
            ) {
              this.buildpack.run.readOnlyAppStorage = true;
            }

            // remove loaded domain from taken domains
            this.takenDomains = this.whiteListDomains(this.takenDomains);
          })
          .catch(() => {
            this.loadError = true;
          });
      }
    },
    setSSL() {
      if (this.ingress.tls?.length == 0) {
        this.ingress.tls = [{ hosts: [], secretName: this.name + "-tls" }];
      }
      this.ingress.tls[0].hosts = [];
      this.ingress.tls[0].secretName = this.name + "-tls";
      this.ingress.hosts.forEach((host, index) => {
        if (this.sslIndex[index]) {
          this.ingress.tls[0].hosts.push(host.host);
        }
      });
    },
    cleanupIngressAnnotations() {
      if (this.ingress.tls[0].hosts.length == 0) {
        delete this.ingress.annotations["cert-manager.io/cluster-issuer"];
        delete this.ingress.annotations["kubernetes.io/tls-acme"];
      } else {
        this.ingress.annotations["cert-manager.io/cluster-issuer"] =
          this.letsecryptClusterIssuer;
        this.ingress.annotations["kubernetes.io/tls-acme"] = "true";
      }

      if (
        this.ingress.annotations[
          "nginx.ingress.kubernetes.io/whitelist-source-range"
        ] == ""
      ) {
        delete this.ingress.annotations[
          "nginx.ingress.kubernetes.io/whitelist-source-range"
        ];
      }

      if (
        this.ingress.annotations[
          "nginx.ingress.kubernetes.io/denylist-source-range"
        ] == ""
      ) {
        delete this.ingress.annotations[
          "nginx.ingress.kubernetes.io/denylist-source-range"
        ];
      }

      // el interruptor ahora guarda "true"/"false" como texto ("false" se
      // conserva, igual que antes); esto quita solo un valor vacío o `false`
      if (
        this.ingress.annotations[
          "nginx.ingress.kubernetes.io/force-ssl-redirect"
        ] == false
      ) {
        delete this.ingress.annotations[
          "nginx.ingress.kubernetes.io/force-ssl-redirect"
        ];
      }

      if (
        this.ingress.annotations[
          "nginx.ingress.kubernetes.io/proxy-buffer-size"
        ] == "4k"
      ) {
        delete this.ingress.annotations[
          "nginx.ingress.kubernetes.io/proxy-buffer-size"
        ];
      }

      if (
        this.ingress.annotations["nginx.ingress.kubernetes.io/enable-cors"] ==
        "false"
      ) {
        delete this.ingress.annotations[
          "nginx.ingress.kubernetes.io/enable-cors"
        ];
        delete this.ingress.annotations[
          "nginx.ingress.kubernetes.io/cors-allow-origin"
        ];
        delete this.ingress.annotations[
          "nginx.ingress.kubernetes.io/cors-allow-headers"
        ];
        delete this.ingress.annotations[
          "nginx.ingress.kubernetes.io/cors-expose-headers"
        ];
        delete this.ingress.annotations[
          "nginx.ingress.kubernetes.io/cors-allow-credentials"
        ];
        delete this.ingress.annotations[
          "nginx.ingress.kubernetes.io/cors-max-age"
        ];
        delete this.ingress.annotations[
          "nginx.ingress.kubernetes.io/cors-allow-methods"
        ];
      }
    },
    async updateApp() {
      if (this.loading || !this.validation.validate()) return;
      if (this.loadError) {
        return;
      }
      this.loading = true;
      try {
        if (
          this.pipelineData.git?.repository &&
          this.gitrepo.ssh_url == this.pipelineData.git.repository.ssh_url
        ) {
          this.gitrepo = this.pipelineData.git.repository;
        }

        if (this.gitrepo.admin == false) {
          //this.gitrepo.clone_url = this.gitrepo.ssh_url.replace(':', '/').replace('git@', 'https://');
          // eslint-disable-next-line no-useless-escape
          const regex =
            /(git@|ssh:|http[s]?:\/\/)([\w.]+)(:|\/)([\w/\-~]+)(\.git)?/;
          this.gitrepo.clone_url = this.gitrepo.ssh_url.replace(
            regex,
            "https://$2/$4$5"
          );
        }

        this.setSSL();
        this.cleanupIngressAnnotations();
        this.applyCustomIngressAnnotations();

        let command = [] as string[];
        if (this.docker.command.length > 0) {
          command = this.docker.command.split(" ");
        } else {
          command = [];
        }

        let postdata = {
          pipeline: this.pipeline,
          phase: this.phase,
          resourceVersion: this.resourceVersion,
          buildpack: this.buildpack,
          name: this.name,
          sleep: this.sleep,
          basicAuth: this.basicAuth,
          gitrepo: this.gitrepo,
          branch: this.branch,
          deploymentstrategy: this.deploymentstrategy,
          buildstrategy: this.buildstrategy,
          image: {
            containerPort: this.containerPort,
            repository: this.docker.image,
            tag: this.docker.tag,
            command: command,
            fetch: this.buildpack?.fetch,
            build: this.buildpack?.build,
            run: this.buildpack?.run,
          },
          autodeploy: this.autodeploy,
          envVars: this.envVars,
          // loop through serviceaccount annotations and convert to object
          serviceAccount: {
            annotations: this.sAAnnotations.reduce((acc, cur) => {
              acc[cur.annotation] = cur.value;
              return acc;
            }, {} as any),
          },
          podsize: this.podsize,
          autoscale: this.autoscale,
          web: {
            replicaCount: this.webreplicas || 0,
            autoscaling: {
              minReplicas: this.webreplicasrange[0] || 0,
              maxReplicas: this.webreplicasrange[1] || 0,
              targetCPUUtilizationPercentage: 80,
              targetMemoryUtilizationPercentage: 80,
            },
          },
          worker: {
            replicaCount: this.workerreplicas || 0,
            autoscaling: {
              minReplicas: this.workerreplicasrange[0] || 0,
              maxReplicas: this.workerreplicasrange[1] || 0,
              targetCPUUtilizationPercentage: 80,
              targetMemoryUtilizationPercentage: 80,
            },
          },
          extraVolumes: this.extraVolumes,
          cronjobs: this.cronjobFormat(this.cronjobs),
          addons: this.addons,
          security: this.security,
          ingress: this.ingress,
          healthcheck: this.healthcheck,
        };

        if (typeof postdata.image.run.securityContext.runAsUser === "string") {
          postdata.image.run.securityContext.runAsUser = parseInt(
            postdata.image.run.securityContext.runAsUser
          );
        }
        if (typeof postdata.image.run.securityContext.runAsGroup === "string") {
          postdata.image.run.securityContext.runAsGroup = parseInt(
            postdata.image.run.securityContext.runAsGroup
          );
        }

        // tipado amplio: axios infiere el tipo de params y choca con el de
        // handledApiErrorConfig
        const params: Record<string, string> | undefined = this.generation
          ? { generation: this.generation }
          : undefined;
        await axios.put(
          `/api/apps/${this.pipeline}/${this.phase}/${this.app}/${this.resourceVersion}`,
          postdata,
          {
            ...handledApiErrorConfig,
            params,
          }
        );
        this.$router.push(`/pipeline/${this.pipeline}/apps`);
      } catch (error) {
        notifyApiError(error, "updateApp", { showValidationDetails: true });
      } finally {
        this.loading = false;
      }
    },
    async createApp() {
      if (this.loading || !this.validation.validate()) return;
      this.loading = true;
      try {
        if (this.pipelineData.buildpack !== undefined) {
          if (
            this.buildpack.build.command !==
              this.pipelineData.buildpack.build.command ||
            this.buildpack.run.command !==
              this.pipelineData.buildpack.run.command
          ) {
            this.buildpack.name = "custom";
          }
        }

        if (
          this.pipelineData.git?.repository &&
          this.gitrepo.ssh_url == this.pipelineData.git.repository.ssh_url
        ) {
          this.gitrepo = this.pipelineData.git.repository;
        }

        if (this.gitrepo.admin == false) {
          // eslint-disable-next-line no-useless-escape
          const regex =
            /(git@|ssh:|http[s]?:\/\/)([\w.]+)(:|\/)([\w/\-~]+)(\.git)?/;
          this.gitrepo.clone_url = this.gitrepo.ssh_url.replace(
            regex,
            "https://$2/$4$5"
          );
        }

        if (this.deploymentstrategy == "git" && this.buildstrategy != "plain") {
          this.docker.image = "ghcr.io/kubero-dev/idler";
          this.docker.tag = "v1";
        }

        this.setSSL();
        this.cleanupIngressAnnotations();
        this.applyCustomIngressAnnotations();

        let postdata = {
          pipeline: this.pipeline,
          buildpack: this.buildpack,
          phase: this.phase,
          name: this.name.toLowerCase(),
          sleep: this.sleep,
          basicAuth: this.basicAuth,
          gitrepo: this.gitrepo,
          branch: this.branch,
          deploymentstrategy: this.deploymentstrategy,
          buildstrategy: this.buildstrategy,
          image: {
            containerPort: this.containerPort,
            repository: this.docker.image,
            tag: this.docker.tag,
            fetch: this.buildpack?.fetch,
            build: this.buildpack?.build,
            run: this.buildpack?.run,
          },
          autodeploy: this.autodeploy,
          envVars: this.envVars,
          serviceAccount: {
            annotations: this.sAAnnotations.reduce((acc, cur) => {
              acc[cur.annotation] = cur.value;
              return acc;
            }, {} as any),
          },
          podsize: this.podsize,
          autoscale: this.autoscale,
          web: {
            replicaCount: this.webreplicas || 0,
            autoscaling: {
              minReplicas: this.webreplicasrange[0] || 0,
              maxReplicas: this.webreplicasrange[1] || 0,
              targetCPUUtilizationPercentage: 80,
              targetMemoryUtilizationPercentage: 80,
            },
          },
          worker: {
            replicaCount: this.workerreplicas || 0,
            autoscaling: {
              minReplicas: this.workerreplicasrange[0] || 0,
              maxReplicas: this.workerreplicasrange[1] || 0,
              targetCPUUtilizationPercentage: 80,
              targetMemoryUtilizationPercentage: 80,
            },
          },
          extraVolumes: this.extraVolumes,
          cronjobs: this.cronjobFormat(this.cronjobs),
          addons: this.addons,
          security: this.security,
          ingress: this.ingress,
          healthcheck: this.healthcheck,
        };

        if (postdata.image.run == undefined) {
          postdata.image.run = {} as BuildpackStepConfig;
        }

        if (typeof postdata.image.run.securityContext.runAsUser === "string") {
          postdata.image.run.securityContext.runAsUser = parseInt(
            postdata.image.run.securityContext.runAsUser
          );
        }
        if (typeof postdata.image.run.securityContext.runAsGroup === "string") {
          postdata.image.run.securityContext.runAsGroup = parseInt(
            postdata.image.run.securityContext.runAsGroup
          );
        }
        /*
        postdata.image.run.securityContext = {
            readOnlyRootFilesystem: this.security.readOnlyRootFilesystem,
            runAsNonRoot: this.security.runAsNonRoot,
            runAsUser: parseInt(this.security.runAsUser),
            runAsGroup: parseInt(this.security.runAsGroup),
            capabilities: {
              add: this.security.capabilities.add,
              drop: this.security.capabilities.drop,
            },
        }
*/
        await axios.post(
          `/api/apps/${this.pipeline}/${this.phase}/${this.app}`,
          postdata,
          handledApiErrorConfig
        );
        this.name = "";
        this.$router.push({ path: "/pipeline/" + this.pipeline + "/apps" });
      } catch (error) {
        notifyApiError(error, "createApp", { showValidationDetails: true });
      } finally {
        this.loading = false;
      }
    },
    addAuthLine() {
      this.basicAuth.accounts.push({
        user: "",
        pass: "",
      });
    },
    removeAuthLine(index: string) {
      for (let i = 0; i < this.basicAuth.accounts.length; i++) {
        if (this.basicAuth.accounts[i].user === index) {
          this.basicAuth.accounts.splice(i, 1);
        }
      }
    },
    addEnvLine() {
      this.envVars.push({
        name: "",
        value: "",
      });
    },
    removeEnvLine(index: string) {
      for (let i = 0; i < this.envVars.length; i++) {
        if (this.envVars[i].name === index) {
          this.envVars.splice(i, 1);
        }
      }
    },
    addSAAnnotationLine() {
      this.sAAnnotations.push({
        annotation: "",
        value: "",
      });
    },
    addCustomIngressAnnotationLine() {
      this.customIngressAnnotations.push({ annotation: "", value: "" });
    },
    removeCustomIngressAnnotationLine(index: number) {
      this.customIngressAnnotations.splice(index, 1);
    },
    customIngressKeyError(key: string): string | true {
      if (key.trim() === "") return true;
      if (key.toLowerCase().includes("snippet")) {
        return "Las anotaciones de snippet no están permitidas";
      }
      if (!CUSTOM_INGRESS_KEY_PATTERN.test(key.trim())) {
        return "Formato de clave no válido (ej: nginx.ingress.kubernetes.io/limit-rps)";
      }
      return true;
    },
    applyCustomIngressAnnotations() {
      const annotations = this.ingress.annotations as Record<string, string>;
      Object.keys(annotations)
        .filter((key) => !MANAGED_INGRESS_ANNOTATIONS.includes(key))
        .forEach((key) => delete annotations[key]);
      this.customIngressAnnotations
        .map((row) => ({ annotation: row.annotation.trim(), value: row.value }))
        .filter(
          (row) =>
            row.annotation !== "" &&
            this.customIngressKeyError(row.annotation) === true &&
            !MANAGED_INGRESS_ANNOTATIONS.includes(row.annotation)
        )
        .forEach((row) => {
          annotations[row.annotation] = row.value;
        });
    },
    removeSAAnnotationLine(index: string) {
      for (let i = 0; i < this.sAAnnotations.length; i++) {
        if (this.sAAnnotations[i].annotation === index) {
          this.sAAnnotations.splice(i, 1);
        }
      }
    },
    downloadEnvFile() {
      // mismo formato NOMBRE=valor que ya entiende parseEnvFile al importar
      const content = this.envVars
        .filter((envvar: EnvVar) => envvar.name.trim() !== "")
        .map((envvar: EnvVar) => `${envvar.name}=${envvar.value}`)
        .join("\n");
      const filename = this.app && this.app !== "new" ? `${this.app}.env` : "app.env";
      const url = window.URL.createObjectURL(new Blob([content]));
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", filename);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    },
    handleFileInput() {
      // check if the file is an array or not
      let envFiles = [] as File[];
      if (!Array.isArray(this.envFile) && this.envFile) {
        envFiles = [this.envFile];
      }

      for (let i = 0; i < envFiles.length; i++) {
        const file = envFiles[i];

        // Validate file type
        if (!file.name?.endsWith(".env") && !file.name.endsWith(".txt")) {
          console.warn(
            `Skipping file ${file.name}: Expected .env or .txt file`
          );
          continue;
        }

        const reader = new FileReader();
        reader.onload = () => {
          try {
            const text = reader.result as string;
            this.parseEnvFile(text);
          } catch (error) {
            console.error("Error parsing env file:", error);
          }
        };

        reader.onerror = () => {
          console.error(`Error reading file ${file.name}`);
        };

        reader.readAsText(file);
      }

      // clear file input
      this.envFile = null;
    },
    parseEnvFile(text: any) {
      const lines = text.split("\n");
      const newEnvVars: EnvVar[] = [];
      const overlaps: { name: string; oldValue: string; newValue: string }[] =
        [];

      for (const line of lines) {
        const trimmedLine = line.trim();
        // Skip empty lines and comments
        if (!trimmedLine || trimmedLine.startsWith("#")) {
          continue;
        }

        const equalIndex = trimmedLine.indexOf("=");
        if (equalIndex === -1) {
          continue; // Skip lines without =
        }

        const name = trimmedLine.substring(0, equalIndex).trim();
        const value = trimmedLine.substring(equalIndex + 1).trim();

        // Remove quotes if present
        const cleanValue = value.replace(/^["']|["']$/g, "");

        if (name) {
          const existingVar = this.envVars.find(
            (envVar) => envVar.name === name
          );
          if (existingVar) {
            // skip if value is the same
            if (existingVar.value === cleanValue) {
              continue;
            }

            // Found overlap - add to overlaps list
            overlaps.push({
              name,
              oldValue: existingVar.value,
              newValue: cleanValue,
            });
          } else {
            // No overlap - can add directly
            newEnvVars.push({ name, value: cleanValue });
          }
        }
      }

      // Add non-overlapping variables immediately
      this.envVars.push(...newEnvVars);

      // If there are overlaps, show dialog
      if (overlaps.length > 0) {
        this.envOverlaps = overlaps;
        this.selectedOverlaps = overlaps.map((overlap) => overlap.name); // Default all selected
        this.envOverlapDialog = true;
      } else if (newEnvVars.length === 0) {
        // Show notification if no new environment variables were found
        Swal.fire({
          toast: true,
          position: 'top-end',
          showConfirmButton: false,
          timer: 3000,
          timerProgressBar: true,
          icon: 'info',
          title: this.$t('app.form.noNewEnvVarsFound'),
          background: "rgb(var(--v-theme-cardBackground))",
          color: "rgba(var(--v-theme-on-background),var(--v-high-emphasis-opacity))",
        });
      }
    },
    addVolumeLine() {
      this.extraVolumes.push({
        name: "example-volume",
        emptyDir: false,
        storageClass: "standard",
        size: "1Gi",
        accessMode: "ReadWriteOnce",
        accessModes: ["ReadWriteMany"],
        mountPath: "/example/path",
      });
    },
    removeVolumeLine(index: string) {
      for (let i = 0; i < this.extraVolumes.length; i++) {
        if (this.extraVolumes[i].name === index) {
          this.extraVolumes.splice(i, 1);
        }
      }
    },
    addCronjobLine() {
      this.cronjobs.push({
        name: "hello world",
        schedule: "* * * * *",
        image: "busybox:1.28",
        command: "/bin/sh -c echo hello world",
        restartPolicy: "OnFailure",
      });
    },
    removeCronjobLine(index: string) {
      for (let i = 0; i < this.cronjobs.length; i++) {
        if (this.cronjobs[i].name === index) {
          this.cronjobs.splice(i, 1);
        }
      }
    },
    cronjobFormat(cronjobs: Cronjob[]) {
      cronjobs.map((cronjob) => {
        // TODO make sure cronjob has a valid structure
        cronjob.name = cronjob.name.replace(/\s/g, "-");
        cronjob.restartPolicy = "OnFailure";

        //cronjob.command = cronjob.command.replace(/\s/g, '');
        //cronjob.command = cronjob.command.replace(/\//g, '-');
        //cronjob.command = cronjob.command.replace(/\*/g, '*');
        //cronjob.command = cronjob.command.split(" ");
        cronjob.command = splitCommand(cronjob.command);
      });
      return cronjobs;
    },
    cronjobUnformat(cronjobs: Cronjob[]) {
      cronjobs.map((cronjob) => {
        cronjob.command = joinCommand(cronjob.command);
      });
      return cronjobs;
    },
    // Environment variable overlap dialog methods
    cancelOverlapDialog() {
      this.envOverlapDialog = false;
      this.envOverlaps = [];
      this.selectedOverlaps = [];
    },
    applyOverlapChanges() {
      // Update existing environment variables with selected new values
      for (const overlap of this.envOverlaps) {
        if (this.selectedOverlaps.includes(overlap.name)) {
          const existingVar = this.envVars.find(
            (envVar) => envVar.name === overlap.name
          );
          if (existingVar) {
            existingVar.value = overlap.newValue;
          }
        }
      }

      // Close dialog and reset state
      this.envOverlapDialog = false;
      this.envOverlaps = [];
      this.selectedOverlaps = [];
    },
  },
});
</script>

<style lang="scss" scoped>
.app-form-page {
  max-width: 1120px;
  padding: 24px 24px 48px;
}

.app-form-header {
  display: flex;
  align-items: center;
  gap: 16px;
  margin: 10px 0 24px;
}

.app-form-header__icon {
  display: grid;
  flex: 0 0 56px;
  width: 56px;
  height: 56px;
  place-items: center;
  border-radius: 14px;
  background: rgba(var(--v-theme-primary), 0.1);
}

.app-form-header__copy {
  display: flex;
  min-width: 0;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
}

.app-form-header__copy .uct-h1 {
  margin: 0;
  overflow-wrap: anywhere;
}

.app-form-header__phase {
  max-width: 100%;
  font-weight: 600;
}

.app-template-warning {
  margin-bottom: 20px;
  border-radius: 12px;
}

.app-basics-card {
  margin-bottom: 24px;
  overflow: hidden;
}

.app-basics-card__body {
  padding: 24px;
}

.app-primary-fields {
  margin-bottom: 0;
}

.app-domains {
  padding: 20px 12px;
  border-top: 1px solid var(--uct-corp-gray-border);
  border-bottom: 1px solid var(--uct-corp-gray-border);
}

.app-domain-row {
  margin-top: 0;
  margin-bottom: 0;
}

.app-domain-row + .app-domain-row {
  margin-top: 4px;
}

.app-domain-row__ssl {
  display: flex;
  min-height: 64px;
  align-items: center;
}

.app-domain-row__remove {
  display: flex;
  min-height: 64px;
  align-items: center;
  justify-content: flex-end;
}

.app-icon-action {
  width: 44px;
  height: 44px;
}

.app-add-domain-action {
  min-height: 44px;
  margin: 4px 12px 0;
  border-radius: 8px;
  font-weight: 600;
}

.app-advanced-toggle {
  padding: 20px 12px 4px;
}

.app-config-panels {
  display: flex;
  width: 100%;
  flex-flow: column nowrap;
  align-items: stretch;
  gap: 10px;
}

.app-config-panels :deep(.v-expansion-panel) {
  flex: 0 0 auto;
  width: 100%;
  overflow: hidden;
  border: 1px solid var(--uct-corp-gray-border);
  border-radius: 12px !important;
  background: rgb(var(--v-theme-cardBackground));
  box-shadow: none;
}

.app-config-panels :deep(.v-expansion-panel::after) {
  display: none;
}

.app-config-panels :deep(.v-expansion-panel-title) {
  min-height: 58px;
  padding: 0 20px;
  background: rgba(var(--v-theme-secondary), 0.42) !important;
  color: rgb(var(--v-theme-on-surface));
  letter-spacing: 0.05em;
}

.app-config-panels :deep(.v-expansion-panel-title:hover) {
  background: rgba(var(--v-theme-primary), 0.08) !important;
}

.app-config-panels :deep(.v-expansion-panel-title:focus-visible) {
  outline: 2px solid rgb(var(--v-theme-primary));
  outline-offset: -3px;
}

.app-config-panels :deep(.v-expansion-panel--active > .v-expansion-panel-title) {
  background: rgba(var(--v-theme-primary), 0.1) !important;
  color: rgb(var(--v-theme-primary));
}

.app-config-panels :deep(.v-expansion-panel-text),
.app-config-panels :deep(.v-expansion-panel-text__wrapper) {
  background: rgb(var(--v-theme-cardBackground));
}

.app-config-panels :deep(.v-expansion-panel-text__wrapper) {
  padding: 22px 20px 8px;
}

.app-basics-card :deep(.v-field),
.app-config-panels :deep(.v-field),
.app-overlap-dialog :deep(.v-field) {
  border: 1px solid var(--uct-corp-gray-border);
  border-radius: 8px;
  background: rgba(var(--v-theme-secondary), 0.24);
}

.app-basics-card :deep(.v-field--focused),
.app-config-panels :deep(.v-field--focused),
.app-overlap-dialog :deep(.v-field--focused) {
  box-shadow: 0 0 0 3px rgba(var(--v-theme-primary), 0.12);
}

.app-icon-action {
  transition: background-color 160ms ease-out, transform 160ms ease-out;
}

.app-icon-action:focus-visible,
.app-add-domain-action:focus-visible,
.app-form-actions .v-btn:focus-visible {
  outline: 2px solid rgb(var(--v-theme-primary));
  outline-offset: 3px;
}

.app-icon-action:hover {
  transform: translateY(-1px);
}

.app-addons-section {
  margin-top: 32px;
  padding-top: 28px;
  border-top: 1px solid var(--uct-corp-gray-border);
}

.app-addons-section > .uct-section-title {
  margin-bottom: 16px;
}

.app-addons-section :deep(.v-card) {
  border: 1px solid var(--uct-corp-gray-border);
  border-radius: 12px;
  box-shadow: none;
}

.app-overlap-table {
  overflow: hidden;
  border: 1px solid var(--uct-corp-gray-border);
  border-radius: 8px;
}

.app-form-actions {
  display: flex;
  justify-content: flex-end;
  padding: 28px 0 8px;
}

.app-form-actions .v-btn {
  min-width: 176px;
  border-radius: 8px;
  font-weight: 650;
}

@media (max-width: 959px) {
  .app-form-page {
    padding-inline: 20px;
  }

  .app-basics-card__body {
    padding-inline: 20px;
  }
}

@media (max-width: 599px) {
  .app-form-page {
    padding: 16px 12px 32px;
  }

  .app-form-header {
    align-items: flex-start;
    margin-bottom: 20px;
  }

  .app-form-header__icon {
    flex-basis: 48px;
    width: 48px;
    height: 48px;
    border-radius: 12px;
  }

  .app-basics-card__body {
    padding: 18px 16px;
  }

  .app-domains {
    padding-inline: 4px;
  }

  .app-domain-row__ssl,
  .app-domain-row__remove {
    min-height: 48px;
    padding-top: 0;
  }

  .app-domain-row__remove {
    justify-content: flex-start;
  }

  .app-add-domain-action {
    width: calc(100% - 24px);
  }

  .app-config-panels :deep(.v-expansion-panel-title) {
    min-height: 54px;
    padding-inline: 16px;
  }

  .app-config-panels :deep(.v-expansion-panel-text__wrapper) {
    padding: 18px 14px 6px;
  }

  .app-form-actions .v-btn {
    width: 100%;
  }
}

@media (prefers-reduced-motion: reduce) {
  .app-icon-action {
    transition: none;
  }
}
</style>
