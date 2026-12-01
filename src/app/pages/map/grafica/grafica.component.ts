import { Component, ElementRef, Input, OnChanges, SimpleChanges } from '@angular/core';
import * as d3 from 'd3';

@Component({
  selector: 'app-grafica',
  templateUrl: './grafica.component.html',
  styleUrls: ['./grafica.component.css']
})
export class GraficaComponent implements OnChanges {

  @Input() data: { country: string, visits: number }[] = [];
  @Input() tipoGrafico: string = '';

  constructor(private elementRef: ElementRef) {}

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['data'] || changes['tipoGrafico']) {
      this.createChart();
    }
  }

  createChart(): void {
    if (this.tipoGrafico === 'barras') {
      this.createChartBarras();
    }
  }

  createChartBarras(): void {
    const svgEl = this.elementRef.nativeElement.querySelector('#chart');
    d3.select(svgEl).selectAll('*').remove();

    if (!this.data || this.data.length === 0) return;

    const margin = { top: 36, right: 24, bottom: 88, left: 56 };
    const width = 650 - margin.left - margin.right;
    const height = 320 - margin.top - margin.bottom;

    const svg = d3.select(svgEl)
      .attr('width', '100%')
      .attr('height', height + margin.top + margin.bottom)
      .attr('viewBox', `0 0 ${width + margin.left + margin.right} ${height + margin.top + margin.bottom}`)
      .append('g')
      .attr('transform', `translate(${margin.left},${margin.top})`);

    const defs = svg.append('defs');
    const gradient = defs.append('linearGradient')
      .attr('id', 'bar-gradient-fam')
      .attr('x1', '0%').attr('y1', '0%')
      .attr('x2', '0%').attr('y2', '100%');

    gradient.append('stop').attr('offset', '0%').attr('stop-color', '#C8643C');
    gradient.append('stop').attr('offset', '100%').attr('stop-color', '#B4532A');

    const x = d3.scaleBand()
      .range([0, width])
      .domain(this.data.map(d => d.country))
      .padding(0.28);

    const maxVal = d3.max(this.data, d => d.visits) || 1;
    const y = d3.scaleLinear()
      .range([height, 0])
      .domain([0, maxVal]);

    svg.append('g')
      .attr('class', 'y axis')
      .call(d3.axisLeft(y).ticks(5).tickSize(-width))
      .style('stroke-dasharray', '3,3')
      .style('color', 'rgba(70, 50, 30, .24)')
      .style('opacity', '0.7');

    svg.append('text')
      .attr('transform', 'rotate(-90)')
      .attr('y', 0 - margin.left + 12)
      .attr('x', 0 - (height / 2))
      .attr('dy', '1em')
      .style('text-anchor', 'middle')
      .style('font-family', 'DM Sans, sans-serif')
      .style('font-size', '12px')
      .style('fill', '#5A6A70')
      .style('font-weight', '600')
      .text('Visitas');

    svg.selectAll('.bar')
      .data(this.data)
      .enter().append('rect')
      .attr('class', 'bar')
      .attr('x', d => x(d.country)!)
      .attr('width', x.bandwidth())
      .attr('y', d => y(d.visits))
      .attr('height', d => Math.max(0, height - y(d.visits)))
      .attr('rx', 8)
      .attr('ry', 8)
      .style('fill', 'url(#bar-gradient-fam)')
      .style('transition', 'opacity .2s ease');

    svg.selectAll('.label')
      .data(this.data)
      .enter().append('text')
      .attr('class', 'label')
      .attr('x', d => x(d.country)! + x.bandwidth() / 2)
      .attr('y', height + 12)
      .attr('dy', '0.75em')
      .style('text-anchor', 'end')
      .style('font-family', 'DM Sans, sans-serif')
      .style('font-size', '11px')
      .style('font-weight', '600')
      .style('fill', '#1E2B30')
      .attr('transform', d => `rotate(-30, ${x(d.country)! + x.bandwidth() / 2}, ${height + 12})`)
      .text(d => d.country);
  }
}
