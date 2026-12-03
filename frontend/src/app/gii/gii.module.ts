import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule, Routes } from '@angular/router';
import { ConsultaImpactoComponent } from './impacto/consulta-impacto.component';
import { IncidenciasListComponent } from './incidencias/incidencias-list.component';
import { FichaImpactoComponent } from './incidencias/ficha-impacto.component';
import { RelacionesComponent } from './admin/relaciones.component';
import { MetricasComponent } from './metricas/metricas.component';

const routes: Routes = [
  { path: '', redirectTo: 'impacto', pathMatch: 'full' },
  { path: 'impacto', component: ConsultaImpactoComponent },
  { path: 'incidencias', component: IncidenciasListComponent },
  { path: 'incidencias/:id', component: FichaImpactoComponent },
  { path: 'admin', component: RelacionesComponent },
  { path: 'metricas', component: MetricasComponent },
];

@NgModule({
  declarations: [
    ConsultaImpactoComponent,
    IncidenciasListComponent,
    FichaImpactoComponent,
    RelacionesComponent,
    MetricasComponent,
  ],
  imports: [CommonModule, FormsModule, RouterModule.forChild(routes)],
})
export class GiiModule {}
