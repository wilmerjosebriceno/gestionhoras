import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule, Routes } from '@angular/router';
import { GcdDashboardComponent } from './dashboard/dashboard.component';
import { CambiosListaComponent } from './cambios/cambios-lista.component';
import { CambioDetalleComponent } from './cambio-detalle/cambio-detalle.component';
import { VersionesComponent } from './versiones/versiones.component';
import { CatalogosComponent } from './catalogos/catalogos.component';
import { DocumentacionComponent } from './documentacion/documentacion.component';

const routes: Routes = [
  { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
  { path: 'dashboard', component: GcdDashboardComponent },
  { path: 'cambios', component: CambiosListaComponent },
  { path: 'cambios/:id', component: CambioDetalleComponent },
  { path: 'versiones', component: VersionesComponent },
  { path: 'catalogos', component: CatalogosComponent },
  { path: 'documentacion', component: DocumentacionComponent },
];

@NgModule({
  declarations: [
    GcdDashboardComponent,
    CambiosListaComponent,
    CambioDetalleComponent,
    VersionesComponent,
    CatalogosComponent,
    DocumentacionComponent,
  ],
  imports: [CommonModule, FormsModule, RouterModule.forChild(routes)],
})
export class GcdModule {}
